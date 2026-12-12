// Admin sign-in for the Keystone Admin UI (cookie session). Shoppers don't sign in:
// orders are opened with an unguessable per-order token instead.
import { createAuth } from '@keystone-6/auth'
import { statelessSessions } from '@keystone-6/core/session'
import { env } from './src/env.ts'

if (env.production && (!env.sessionSecret || env.sessionSecret.length < 32)) {
  throw new Error('SESSION_SECRET must be set (32+ characters) in production')
}

const { withAuth } = createAuth({
  listKey: 'User',
  identityField: 'email',
  sessionData: 'name email',
  secretField: 'password',
})

const session = statelessSessions({
  maxAge: 60 * 60 * 24 * 30,
  secret: env.sessionSecret ?? 'dev-only-secret-change-me-dev-only-secret',
})

export { withAuth, session }
