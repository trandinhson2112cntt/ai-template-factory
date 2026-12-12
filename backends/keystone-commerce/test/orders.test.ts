import { test } from 'node:test'
import assert from 'node:assert/strict'
import { applyPaymentEvent, orderForCustomer, startCheckout } from '../src/services/orders.ts'
import { DevProvider } from '../src/services/payments.ts'
import { memoryRepo, sampleProducts } from './memory-repo.ts'

const setup = () => {
  const repo = memoryRepo(sampleProducts())
  const deps = { repo, payments: new DevProvider('http://localhost:3000'), currency: 'usd', allowedOrigins: ['http://localhost:4377'] }
  return { repo, deps }
}
const body = { items: [{ productId: 'p1', quantity: 2 }], email: 'a@b.co', successUrl: 'http://localhost:4377/checkout/success', cancelUrl: 'http://localhost:4377/cart' }

test('checkout creates a pending order with server prices and a session', async () => {
  const { repo, deps } = setup()
  const r = await startCheckout(deps, { ...body, items: [{ productId: 'p1', quantity: 2, price: 1 }] })
  assert.equal(r.total, 3000)
  assert.match(r.code, /^ORD-[A-Z2-9]{8}$/)
  const o = repo.orders.get(r.orderId)!
  assert.equal(o.status, 'pending')
  assert.equal(o.paymentProvider, 'dev')
  const success = new URL(new URL(r.checkoutUrl).searchParams.get('success')!)
  assert.equal(success.searchParams.get('order'), r.orderId)
  assert.equal(success.searchParams.get('token'), r.token)
})

test('payment events are idempotent and checked against the order', async () => {
  const { repo, deps } = setup()
  const r = await startCheckout(deps, body)
  const sessionId = repo.orders.get(r.orderId)!.paymentSessionId!
  assert.deepEqual(await applyPaymentEvent(repo, { type: 'paid', orderId: r.orderId, sessionId: 'other', paymentRef: null, email: null, amount: 3000 }), { handled: false, reason: 'session does not match order' })
  assert.equal((await applyPaymentEvent(repo, { type: 'paid', orderId: r.orderId, sessionId, paymentRef: 'pi_1', email: null, amount: 1 })).handled, false)
  assert.equal((await applyPaymentEvent(repo, { type: 'paid', orderId: r.orderId, sessionId, paymentRef: 'pi_1', email: null, amount: 3000 })).handled, true)
  assert.equal(repo.products[0].stock, 3)
  // Stripe retries the same event: no second stock decrement.
  assert.equal((await applyPaymentEvent(repo, { type: 'paid', orderId: r.orderId, sessionId, paymentRef: 'pi_1', email: null, amount: 3000 })).handled, false)
  assert.equal(repo.products[0].stock, 3)
  // A late "expired" does not cancel a paid order.
  assert.equal((await applyPaymentEvent(repo, { type: 'expired', orderId: r.orderId, sessionId })).handled, false)
  assert.equal(repo.orders.get(r.orderId)!.status, 'paid')
})

test('customers need the order token to read an order', async () => {
  const { repo, deps } = setup()
  const r = await startCheckout(deps, body)
  const pub = await orderForCustomer(repo, r.orderId, r.token)
  assert.equal(pub.code, r.code)
  assert.equal('accessToken' in pub, false)
  await assert.rejects(orderForCustomer(repo, r.orderId, 'wrong'), /not found/)
  await assert.rejects(orderForCustomer(repo, r.orderId, undefined), /not found/)
})
