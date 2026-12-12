// All configuration comes from env vars, see .env.example.
const list = (v: string | undefined) => (v ?? '').split(',').map(s => s.trim()).filter(Boolean)

export const env = {
  databaseUrl: process.env.DATABASE_URL ?? 'postgres://postgres:pg@localhost:5432/store',
  sessionSecret: process.env.SESSION_SECRET,
  publicUrl: (process.env.PUBLIC_URL ?? 'http://localhost:3000').replace(/\/$/, ''),
  allowedOrigins: list(process.env.STORE_ALLOWED_ORIGINS ?? 'http://localhost:4377,http://127.0.0.1:4377,http://localhost:3001'),
  currency: (process.env.STORE_CURRENCY ?? 'usd').toLowerCase(),
  stripeSecretKey: process.env.STRIPE_SECRET_KEY ?? '',
  stripeWebhookSecret: process.env.STRIPE_WEBHOOK_SECRET ?? '',
  /** Live keys are refused unless this is set on purpose. Roadmap step 5 is test mode only. */
  allowLiveStripe: process.env.STRIPE_ALLOW_LIVE === '1',
  adminEmail: process.env.ADMIN_EMAIL ?? 'admin@example.com',
  adminPassword: process.env.ADMIN_PASSWORD ?? '',
  production: process.env.NODE_ENV === 'production',
}
