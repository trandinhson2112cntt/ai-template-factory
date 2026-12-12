# keystone-commerce: backend for the Cart + Admin plugins

Keystone 8 (`@keystone-6/core` 8.3) + Prisma 7 + Postgres, Stripe Checkout in **test mode**.
One backend serves the generated web site today and an Expo app later, over the same REST API.

```
keystone.ts            Keystone config: Postgres (Prisma pg adapter), admin auth, mounts the store API
schema.ts              Lists = database + Admin UI: User (admins), Product, Order, OrderItem
auth.ts                Admin sign-in (cookie session). Shoppers never sign in: each order has a secret token
src/services/          Business rules, no Keystone import (roadmap: service layer separate from Keystone,
  cart.ts                so it can move to Cloudflare Workers + D1 later)
  orders.ts            checkout, payment events, order lookup on a small StoreRepo interface
  payments.ts          StripeProvider (Checkout + signed webhooks) and DevProvider (fake checkout page)
src/http/              Keystone adapters: StoreRepo on Prisma, Express routes
seed/seed.ts           Products from a generated site.json (or demo products)
test/                  node --test, no database needed
```

## Run

```bash
cp .env.example .env            # then fill it in; Keystone does not read .env itself, so:
set -a; . ./.env; set +a        # (or use your process manager / host's env settings)
npm install
npm run dev                     # Admin UI + API on http://localhost:3000, creates tables, creates the first admin
npm run seed -- ../web/src/content/site.json   # optional: products from the AI's product grid
npm test
```

Local Postgres: `docker run -d -e POSTGRES_PASSWORD=pg -e POSTGRES_DB=store -p 5432:5432 postgres:16`.

## Store API (used by the Cart plugin)

| Method | Path | |
|---|---|---|
| GET | `/api/store/config` | currency, payment provider |
| GET | `/api/store/products` | products with status "active" |
| POST | `/api/store/checkout` | `{ items: [{ productId, quantity }], email?, successUrl, cancelUrl }` → `{ orderId, code, token, checkoutUrl }` |
| GET | `/api/store/orders/:id?token=` | order summary for the success page |
| POST | `/api/store/webhooks/stripe` | Stripe events, signature checked on the raw body |

Rules enforced on the server: prices always come from the database, stock and status are checked at checkout and stock is taken when the payment succeeds (in one transaction, retries are no-ops), the paid amount must equal the order total, return URLs must be on `STORE_ALLOWED_ORIGINS` (no open redirect), CORS only for those origins.

## Stripe (test mode)

1. Stripe Dashboard in **Test mode** → Developers → API keys → copy the `sk_test_...` key into `STRIPE_SECRET_KEY`. Live keys are refused unless `STRIPE_ALLOW_LIVE=1`.
2. Webhook in dev: `stripe listen --forward-to localhost:3000/api/store/webhooks/stripe`, put the printed `whsec_...` in `STRIPE_WEBHOOK_SECRET`. In production add an endpoint for `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.expired`.
3. Pay with card `4242 4242 4242 4242`, any future date, any CVC.

Without `STRIPE_SECRET_KEY` the backend uses a built-in fake checkout page (Pay / Cancel buttons) so the whole flow works offline. It is disabled when `NODE_ENV=production`.

## Admin

Open http://localhost:3000 and sign in with `ADMIN_EMAIL` / `ADMIN_PASSWORD` (if no password is set, a random one is printed on first start). Products: name, slug, price in the smallest currency unit, stock (empty = unlimited), status. Orders: status, items, Stripe PaymentIntent id; staff can mark orders fulfilled or refunded (refunds themselves are done in Stripe).

Set `KEYSTONE_TELEMETRY_DISABLED=1` to turn off Keystone's anonymous telemetry.
