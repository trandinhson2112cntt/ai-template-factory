// Payment providers behind one interface. Stripe Checkout (test mode) for real
// card flows; "dev" is a built-in fake checkout page so the whole flow works
// without any Stripe account (local preview, CI, demos).
import Stripe from 'stripe'
import { CartError, type PricedCart } from './cart.ts'

export interface CheckoutRequest {
  orderId: string
  orderCode: string
  cart: PricedCart
  email: string | null
  successUrl: string
  cancelUrl: string
}

export interface CheckoutSession {
  provider: 'stripe' | 'dev'
  sessionId: string
  url: string
}

/** A payment event, already verified, in provider-neutral terms. */
export type PaymentEvent =
  | { type: 'paid'; orderId: string; sessionId: string; paymentRef: string | null; email: string | null; amount: number | null }
  | { type: 'expired'; orderId: string; sessionId: string }
  | { type: 'ignored'; reason: string }

export interface PaymentProvider {
  id: 'stripe' | 'dev'
  createCheckout(req: CheckoutRequest): Promise<CheckoutSession>
}

export function assertTestKey(key: string, allowLive: boolean) {
  if (key.startsWith('sk_live_') || key.startsWith('rk_live_')) {
    if (!allowLive) throw new Error('STRIPE_SECRET_KEY is a live key. This backend runs Stripe in test mode only; set STRIPE_ALLOW_LIVE=1 to override on purpose.')
  } else if (!key.startsWith('sk_test_') && !key.startsWith('rk_test_')) {
    throw new Error('STRIPE_SECRET_KEY must be a Stripe secret key (sk_test_...)')
  }
}

export class StripeProvider implements PaymentProvider {
  readonly id = 'stripe' as const
  readonly stripe: Stripe
  readonly webhookSecret: string

  constructor(secretKey: string, webhookSecret: string, opts: { allowLive?: boolean; stripe?: Stripe } = {}) {
    assertTestKey(secretKey, opts.allowLive ?? false)
    this.stripe = opts.stripe ?? new Stripe(secretKey, { appInfo: { name: 'ai-template-studio-commerce' } })
    this.webhookSecret = webhookSecret
  }

  async createCheckout(req: CheckoutRequest): Promise<CheckoutSession> {
    const session = await this.stripe.checkout.sessions.create({
      mode: 'payment',
      client_reference_id: req.orderId,
      metadata: { orderId: req.orderId, orderCode: req.orderCode },
      payment_intent_data: { metadata: { orderId: req.orderId, orderCode: req.orderCode } },
      customer_email: req.email ?? undefined,
      line_items: req.cart.lines.map(l => ({
        quantity: l.quantity,
        price_data: {
          currency: req.cart.currency,
          unit_amount: l.unitPrice,
          product_data: { name: l.product.name, images: l.product.image?.startsWith('https://') ? [l.product.image] : undefined, metadata: { productId: l.product.id } },
        },
      })),
      success_url: req.successUrl,
      cancel_url: req.cancelUrl,
      expires_at: Math.floor(Date.now() / 1000) + 60 * 60,
    })
    if (!session.url) throw new CartError('provider', 'Stripe did not return a checkout URL', 502)
    return { provider: 'stripe', sessionId: session.id, url: session.url }
  }

  /** Verifies the Stripe-Signature header on the raw body, then maps the event. */
  parseWebhook(rawBody: Buffer | string, signature: string | undefined): PaymentEvent {
    if (!this.webhookSecret) throw new CartError('webhook_config', 'STRIPE_WEBHOOK_SECRET is not set', 500)
    if (!signature) throw new CartError('webhook_signature', 'Missing Stripe-Signature header')
    let event: Stripe.Event
    try {
      event = this.stripe.webhooks.constructEvent(rawBody, signature, this.webhookSecret)
    } catch (e) {
      throw new CartError('webhook_signature', `Invalid webhook signature: ${(e as Error).message}`)
    }
    if (event.type === 'checkout.session.completed' || event.type === 'checkout.session.async_payment_succeeded') {
      const s = event.data.object as Stripe.Checkout.Session
      const orderId = s.metadata?.orderId ?? s.client_reference_id
      if (!orderId) return { type: 'ignored', reason: 'session has no orderId' }
      if (s.payment_status !== 'paid') return { type: 'ignored', reason: `payment_status ${s.payment_status}` }
      const pi = typeof s.payment_intent === 'string' ? s.payment_intent : s.payment_intent?.id ?? null
      return { type: 'paid', orderId, sessionId: s.id, paymentRef: pi, email: s.customer_details?.email ?? null, amount: s.amount_total ?? null }
    }
    if (event.type === 'checkout.session.expired') {
      const s = event.data.object as Stripe.Checkout.Session
      const orderId = s.metadata?.orderId ?? s.client_reference_id
      return orderId ? { type: 'expired', orderId, sessionId: s.id } : { type: 'ignored', reason: 'session has no orderId' }
    }
    return { type: 'ignored', reason: `event ${event.type}` }
  }
}

/** Fake checkout: a page on this backend with "Pay" and "Cancel" buttons. Never enabled in production. */
export class DevProvider implements PaymentProvider {
  readonly id = 'dev' as const
  readonly publicUrl: string
  constructor(publicUrl: string) {
    this.publicUrl = publicUrl
  }
  async createCheckout(req: CheckoutRequest): Promise<CheckoutSession> {
    const sessionId = `dev_${crypto.randomUUID()}`
    const q = new URLSearchParams({ session: sessionId, success: req.successUrl, cancel: req.cancelUrl })
    return { provider: 'dev', sessionId, url: `${this.publicUrl}/api/store/dev-checkout/${encodeURIComponent(req.orderId)}?${q}` }
  }
}
