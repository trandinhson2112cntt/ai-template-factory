import { test } from 'node:test'
import assert from 'node:assert/strict'
import Stripe from 'stripe'
import { StripeProvider, assertTestKey } from '../src/services/payments.ts'
import { priceCart } from '../src/services/cart.ts'
import { sampleProducts } from './memory-repo.ts'

const SECRET = 'whsec_test_secret'

test('live keys are refused unless explicitly allowed', () => {
  assert.throws(() => assertTestKey('sk_live_abc', false), /test mode only/)
  assert.doesNotThrow(() => assertTestKey('sk_live_abc', true))
  assert.doesNotThrow(() => assertTestKey('sk_test_abc', false))
  assert.throws(() => assertTestKey('pk_test_abc', false), /secret key/)
})

test('createCheckout sends server prices to Stripe Checkout', async () => {
  let sent: any
  const fake = { checkout: { sessions: { create: async (p: unknown) => ((sent = p), { id: 'cs_test_1', url: 'https://checkout.stripe.com/c/pay/cs_test_1' }) } } } as unknown as Stripe
  const provider = new StripeProvider('sk_test_x', SECRET, { stripe: fake })
  const cart = priceCart([{ productId: 'p1', quantity: 2 }, { productId: 'p2', quantity: 1 }], sampleProducts(), 'usd')
  const s = await provider.createCheckout({ orderId: 'o1', orderCode: 'ORD-1', cart, email: 'a@b.co', successUrl: 'http://x/s', cancelUrl: 'http://x/c' })
  assert.equal(s.sessionId, 'cs_test_1')
  assert.equal(sent.mode, 'payment')
  assert.equal(sent.metadata.orderId, 'o1')
  assert.deepEqual(sent.line_items.map((l: any) => [l.quantity, l.price_data.unit_amount]), [[2, 1500], [1, 700]])
  assert.deepEqual(sent.line_items[1].price_data.product_data.images, ['https://example.com/phin.jpg'])
})

test('webhooks: signature is verified, events are mapped', () => {
  const provider = new StripeProvider('sk_test_x', SECRET)
  const event = (type: string, object: object) => JSON.stringify({ id: 'evt_1', object: 'event', type, data: { object } })
  const sign = (payload: string, secret = SECRET) => provider.stripe.webhooks.generateTestHeaderString({ payload, secret })

  const paid = event('checkout.session.completed', { id: 'cs_1', object: 'checkout.session', metadata: { orderId: 'o1' }, payment_status: 'paid', payment_intent: 'pi_1', amount_total: 3700, customer_details: { email: 'a@b.co' } })
  assert.deepEqual(provider.parseWebhook(paid, sign(paid)), { type: 'paid', orderId: 'o1', sessionId: 'cs_1', paymentRef: 'pi_1', email: 'a@b.co', amount: 3700 })
  assert.throws(() => provider.parseWebhook(paid, sign(paid, 'whsec_other')), /Invalid webhook signature/)
  assert.throws(() => provider.parseWebhook(paid.replace('3700', '1'), sign(paid)), /Invalid webhook signature/)
  assert.throws(() => provider.parseWebhook(paid, undefined), /Missing Stripe-Signature/)

  const unpaid = event('checkout.session.completed', { id: 'cs_2', metadata: { orderId: 'o2' }, payment_status: 'unpaid' })
  assert.equal(provider.parseWebhook(unpaid, sign(unpaid)).type, 'ignored')
  const expired = event('checkout.session.expired', { id: 'cs_3', client_reference_id: 'o3' })
  assert.deepEqual(provider.parseWebhook(expired, sign(expired)), { type: 'expired', orderId: 'o3', sessionId: 'cs_3' })
})
