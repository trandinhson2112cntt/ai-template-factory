// Commerce backend for the Cart + Admin plugins.
//   Admin UI:  http://localhost:3000        (Keystone, sign in with ADMIN_EMAIL)
//   Store API: http://localhost:3000/api/store/...  (see src/http/store-api.ts)
import { config } from '@keystone-6/core'
import { PrismaPg } from '@prisma/adapter-pg'
import { lists } from './schema.ts'
import { withAuth, session } from './auth.ts'
import { env } from './src/env.ts'
import { mountStoreApi } from './src/http/store-api.ts'
import { randomHex } from './src/services/orders.ts'

export default withAuth(
  config({
    db: {
      provider: 'postgresql',
      prismaClientOptions: () => ({ adapter: new PrismaPg({ connectionString: env.databaseUrl }) }),
      async onConnect(context) {
        // First run: create the admin user from ADMIN_EMAIL / ADMIN_PASSWORD (or a random password, printed once).
        const sudo = context.sudo()
        if ((await sudo.db.User.count()) !== 0) return
        const password = env.adminPassword || randomHex(12)
        await sudo.db.User.createOne({ data: { name: 'Admin', email: env.adminEmail, password } })
        console.log(`Created admin user: ${env.adminEmail}${env.adminPassword ? '' : ` / ${password}`}`)
      },
    },
    server: {
      port: Number(process.env.PORT ?? 3000),
      extendExpressApp: (app, commonContext) => mountStoreApi(app, commonContext),
    },
    graphql: { playground: !env.production },
    ui: { isAccessAllowed: ({ session }) => Boolean(session?.itemId) },
    lists,
    session,
  }),
)
