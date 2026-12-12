// Public REST API used by the Cart plugin (web today, Expo later):
//   GET  /api/store/config
//   GET  /api/store/products
//   POST /api/store/checkout            { items: [{ productId, quantity }], email?, successUrl, cancelUrl }
//   GET  /api/store/orders/:id?token=   order summary for the success page
//   POST /api/store/webhooks/stripe     Stripe events (raw body, signature checked)
//   GET/POST /api/store/dev-checkout/:id  fake checkout when no Stripe key (never in production)
import express, { type Express, type Request, type Response, type NextFunction } from 'express'
import type { KeystoneContext } from '@keystone-6/core/types'
import { env } from '../env.ts'
import { CartError } from '../services/cart.ts'
import { applyPaymentEvent, orderForCustomer, startCheckout } from '../services/orders.ts'
import { DevProvider, StripeProvider, type PaymentProvider } from '../services/payments.ts'
import { keystoneRepo, listActiveProducts } from './keystone-repo.ts'

export function makePaymentProvider(): PaymentProvider {
  if (env.stripeSecretKey) return new StripeProvider(env.stripeSecretKey, env.stripeWebhookSecret, { allowLive: env.allowLiveStripe })
  if (env.production) throw new Error('STRIPE_SECRET_KEY is required in production (the fake dev checkout is disabled)')
  return new DevProvider(env.publicUrl)
}

function cors(req: Request, res: Response, next: NextFunction) {
  const origin = req.headers.origin
  if (origin && env.allowedOrigins.includes(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin)
    res.setHeader('Vary', 'Origin')
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type')
  }
  if (req.method === 'OPTIONS') {
    res.status(204).end()
    return
  }
  next()
}

const sendError = (res: Response, e: unknown) => {
  if (e instanceof CartError) return res.status(e.status).json({ error: { code: e.code, message: e.message } })
  console.error('[store-api]', e)
  return res.status(500).json({ error: { code: 'internal', message: 'Something went wrong' } })
}

const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)

export function mountStoreApi(app: Express, commonContext: KeystoneContext) {
  const payments = makePaymentProvider()
  const deps = () => ({ repo: keystoneRepo(commonContext), payments, currency: env.currency, allowedOrigins: env.allowedOrigins })
  console.log(`[store-api] payments: ${payments.id}${payments.id === 'stripe' ? ' (test mode)' : ' (fake checkout, no Stripe key)'}; currency ${env.currency}`)

  const r = express.Router()
  r.use(cors)

  // Stripe needs the exact bytes it signed, so this route parses the body itself.
  r.post('/webhooks/stripe', express.raw({ type: '*/*', limit: '1mb' }), async (req, res) => {
    try {
      if (!(payments instanceof StripeProvider)) throw new CartError('webhook_config', 'Stripe is not configured', 404)
      const ev = payments.parseWebhook(req.body as Buffer, req.headers['stripe-signature'] as string | undefined)
      const result = await applyPaymentEvent(keystoneRepo(commonContext), ev)
      res.json({ received: true, ...result })
    } catch (e) {
      sendError(res, e)
    }
  })

  r.use(express.json({ limit: '64kb' }))

  r.get('/config', (_req, res) => {
    res.json({ currency: env.currency, payments: payments.id, testMode: payments.id === 'dev' || !env.stripeSecretKey.includes('_live_') })
  })

  r.get('/products', async (_req, res) => {
    try {
      res.setHeader('Cache-Control', 'public, max-age=30')
      res.json({ currency: env.currency, products: await listActiveProducts(commonContext) })
    } catch (e) {
      sendError(res, e)
    }
  })

  r.post('/checkout', async (req, res) => {
    try {
      res.status(201).json(await startCheckout(deps(), req.body))
    } catch (e) {
      sendError(res, e)
    }
  })

  r.get('/orders/:id', async (req, res) => {
    try {
      res.setHeader('Cache-Control', 'no-store')
      res.json(await orderForCustomer(keystoneRepo(commonContext), req.params.id, req.query.token))
    } catch (e) {
      sendError(res, e)
    }
  })

  if (payments instanceof DevProvider) {
    // A tiny stand-in for Stripe's hosted page. The return URLs were already checked at checkout.
    r.get('/dev-checkout/:id', async (req, res) => {
      const order = await keystoneRepo(commonContext).getOrder(req.params.id)
      const session = String(req.query.session ?? '')
      if (!order || order.paymentSessionId !== session) return res.status(404).send('Unknown checkout session')
      const money = (n: number) => new Intl.NumberFormat('en', { style: 'currency', currency: order.currency }).format(n / (['vnd', 'jpy', 'krw'].includes(order.currency) ? 1 : 100))
      const rows = order.items.map(i => `<tr><td>${esc(i.name)} × ${i.quantity}</td><td style="text-align:right">${money(i.lineTotal)}</td></tr>`).join('')
      res.type('html').send(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Test checkout</title>
<body style="font-family:system-ui;max-width:420px;margin:48px auto;padding:0 16px">
<p style="background:#fef3c7;padding:8px 12px;border-radius:8px">Test checkout (no Stripe key set). No money moves.</p>
<h2>${esc(order.code)}</h2><table style="width:100%">${rows}<tr><td><b>Total</b></td><td style="text-align:right"><b>${money(order.total)}</b></td></tr></table>
<form method="post" style="display:flex;gap:8px;margin-top:24px">
<input type="hidden" name="session" value="${esc(session)}"><input type="hidden" name="success" value="${esc(String(req.query.success ?? ''))}"><input type="hidden" name="cancel" value="${esc(String(req.query.cancel ?? ''))}">
<button name="action" value="pay" style="flex:1;padding:12px;background:#635bff;color:#fff;border:0;border-radius:8px">Pay (test)</button>
<button name="action" value="cancel" style="padding:12px;border-radius:8px">Cancel</button></form></body>`)
    })
    r.post('/dev-checkout/:id', express.urlencoded({ extended: false }), async (req, res) => {
      try {
        const repo = keystoneRepo(commonContext)
        const order = await repo.getOrder(req.params.id)
        const { session, success, cancel, action } = req.body as Record<string, string>
        if (!order || order.paymentSessionId !== session) throw new CartError('not_found', 'Unknown checkout session', 404)
        // Same guard as checkout: only send people back to allowed sites.
        const target = action === 'pay' ? success : cancel
        if (!env.allowedOrigins.includes(new URL(target).origin)) throw new CartError('bad_return_url', 'Return URL not allowed')
        await applyPaymentEvent(repo, action === 'pay'
          ? { type: 'paid', orderId: order.id, sessionId: session, paymentRef: `dev_pi_${order.code}`, email: null, amount: order.total }
          : { type: 'expired', orderId: order.id, sessionId: session })
        res.redirect(303, target)
      } catch (e) {
        sendError(res, e)
      }
    })
  }

  app.use('/api/store', r)
}
