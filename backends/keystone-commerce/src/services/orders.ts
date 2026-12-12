// Order use cases on top of a small repository interface. Keystone implements the
// repository today (src/http/keystone-repo.ts); a Workers + D1 version can later.
import { checkReturnUrl, parseCartInput, priceCart, CartError, type PricedCart, type PricedProduct } from './cart.ts'
import type { PaymentEvent, PaymentProvider } from './payments.ts'

export type OrderStatus = 'pending' | 'paid' | 'cancelled' | 'fulfilled' | 'refunded'

export interface OrderRecord {
  id: string
  code: string
  status: OrderStatus
  email: string | null
  currency: string
  total: number
  accessToken: string
  paymentProvider: string | null
  paymentSessionId: string | null
  paymentRef: string | null
  createdAt: string
  items: { productId: string | null; name: string; unitPrice: number; quantity: number; lineTotal: number }[]
}

export interface StoreRepo {
  productsByIds(ids: string[]): Promise<PricedProduct[]>
  createOrder(data: { code: string; email: string | null; cart: PricedCart; accessToken: string }): Promise<OrderRecord>
  setPaymentSession(orderId: string, provider: string, sessionId: string): Promise<void>
  getOrder(orderId: string): Promise<OrderRecord | null>
  /**
   * Moves a pending order to paid and takes the items out of stock, atomically.
   * Returns false when the order was not pending (webhook retries are no-ops).
   */
  markPaid(orderId: string, payment: { paymentRef: string | null; email: string | null }): Promise<boolean>
  markCancelled(orderId: string): Promise<boolean>
}

export interface StoreDeps {
  repo: StoreRepo
  payments: PaymentProvider
  currency: string
  allowedOrigins: string[]
}

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
export function newOrderCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(8))
  return 'ORD-' + Array.from(bytes, b => CODE_ALPHABET[b % CODE_ALPHABET.length]).join('')
}
export const randomHex = (bytes: number) => Array.from(crypto.getRandomValues(new Uint8Array(bytes)), b => b.toString(16).padStart(2, '0')).join('')
export const newAccessToken = () => randomHex(24)

const withParams = (url: string, params: Record<string, string>) => {
  const u = new URL(url)
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v)
  return u.toString()
}

/** Price the cart server-side, create a pending order, open a checkout session. */
export async function startCheckout(deps: StoreDeps, body: unknown) {
  const b = (body ?? {}) as { email?: unknown; successUrl?: unknown; cancelUrl?: unknown }
  const input = parseCartInput(body)
  const successUrl = checkReturnUrl(b.successUrl, deps.allowedOrigins)
  const cancelUrl = checkReturnUrl(b.cancelUrl, deps.allowedOrigins)
  const email = typeof b.email === 'string' && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(b.email) ? b.email : null
  const products = await deps.repo.productsByIds(input.map(i => i.productId))
  const cart = priceCart(input, products, deps.currency)
  if (cart.total <= 0) throw new CartError('zero_total', 'Order total must be above zero')

  const order = await deps.repo.createOrder({ code: newOrderCode(), email, cart, accessToken: newAccessToken() })
  const back = { order: order.id, token: order.accessToken }
  const session = await deps.payments.createCheckout({
    orderId: order.id,
    orderCode: order.code,
    cart,
    email,
    successUrl: withParams(successUrl, back),
    cancelUrl: withParams(cancelUrl, back),
  })
  await deps.repo.setPaymentSession(order.id, session.provider, session.sessionId)
  return { orderId: order.id, code: order.code, token: order.accessToken, checkoutUrl: session.url, total: cart.total, currency: cart.currency }
}

export async function applyPaymentEvent(repo: StoreRepo, ev: PaymentEvent) {
  if (ev.type === 'ignored') return { handled: false, reason: ev.reason }
  const order = await repo.getOrder(ev.orderId)
  if (!order) return { handled: false, reason: 'unknown order' }
  if (order.paymentSessionId && order.paymentSessionId !== ev.sessionId) return { handled: false, reason: 'session does not match order' }
  if (ev.type === 'paid') {
    if (ev.amount !== null && ev.amount !== order.total) return { handled: false, reason: `amount ${ev.amount} != order total ${order.total}` }
    return { handled: await repo.markPaid(order.id, { paymentRef: ev.paymentRef, email: ev.email }) }
  }
  return { handled: await repo.markCancelled(order.id) }
}

/** Public order view for the success page: needs the order's access token. */
export async function orderForCustomer(repo: StoreRepo, orderId: string, token: unknown) {
  const order = await repo.getOrder(orderId)
  if (!order || typeof token !== 'string' || !timingSafeEqual(order.accessToken, token)) throw new CartError('not_found', 'Order not found', 404)
  const { accessToken: _t, paymentSessionId: _s, paymentRef: _r, ...pub } = order
  return pub
}

function timingSafeEqual(a: string, b: string) {
  if (a.length !== b.length) return false
  let d = 0
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return d === 0
}
