// StoreRepo implemented on Keystone's Prisma client.
import type { KeystoneContext } from '@keystone-6/core/types'
import type { PricedProduct } from '../services/cart.ts'
import type { OrderRecord, StoreRepo } from '../services/orders.ts'

// Prisma's generated client types live in node_modules/.prisma; keep this adapter loosely typed.
type Db = any // eslint-disable-line @typescript-eslint/no-explicit-any

const toProduct = (p: Db): PricedProduct => ({
  id: p.id, name: p.name, slug: p.slug, price: p.price, currency: p.currency, stock: p.stock ?? null, status: p.status, image: p.image || null,
})

const toOrder = (o: Db): OrderRecord => ({
  id: o.id, code: o.code, status: o.status, email: o.email || null, currency: o.currency, total: o.total,
  accessToken: o.accessToken, paymentProvider: o.paymentProvider || null, paymentSessionId: o.paymentSessionId || null,
  paymentRef: o.paymentRef || null, createdAt: new Date(o.createdAt).toISOString(),
  items: (o.items ?? []).map((i: Db) => ({ productId: i.productId ?? null, name: i.name, unitPrice: i.unitPrice, quantity: i.quantity, lineTotal: i.lineTotal })),
})

export function keystoneRepo(context: KeystoneContext): StoreRepo {
  const prisma: Db = context.sudo().prisma
  return {
    async productsByIds(ids) {
      return (await prisma.product.findMany({ where: { id: { in: ids } } })).map(toProduct)
    },
    async createOrder({ code, email, cart, accessToken }) {
      const o = await prisma.order.create({
        data: {
          code, email: email ?? '', currency: cart.currency, total: cart.total, accessToken, status: 'pending',
          items: {
            create: cart.lines.map(l => ({
              product: { connect: { id: l.product.id } }, name: l.product.name, unitPrice: l.unitPrice, quantity: l.quantity, lineTotal: l.lineTotal,
            })),
          },
        },
        include: { items: true },
      })
      return toOrder(o)
    },
    async setPaymentSession(orderId, provider, sessionId) {
      await prisma.order.update({ where: { id: orderId }, data: { paymentProvider: provider, paymentSessionId: sessionId } })
    },
    async getOrder(orderId) {
      const o = await prisma.order.findUnique({ where: { id: orderId }, include: { items: true } })
      return o ? toOrder(o) : null
    },
    async markPaid(orderId, { paymentRef, email }) {
      return prisma.$transaction(async (tx: Db) => {
        const current = await tx.order.findUnique({ where: { id: orderId } })
        const r = await tx.order.updateMany({
          where: { id: orderId, status: 'pending' },
          data: { status: 'paid', paidAt: new Date(), paymentRef: paymentRef ?? '', email: current?.email || email || '' },
        })
        if (r.count === 0) return false
        const items = await tx.orderItem.findMany({ where: { orderId } })
        for (const it of items) {
          if (!it.productId) continue
          await tx.product.updateMany({ where: { id: it.productId, stock: { not: null } }, data: { stock: { decrement: it.quantity } } })
        }
        return true
      })
    },
    async markCancelled(orderId) {
      const r = await prisma.order.updateMany({ where: { id: orderId, status: 'pending' }, data: { status: 'cancelled' } })
      return r.count > 0
    },
  }
}

export async function listActiveProducts(context: KeystoneContext) {
  const prisma: Db = context.sudo().prisma
  const rows = await prisma.product.findMany({ where: { status: 'active' }, orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] })
  return rows.map((p: Db) => ({ ...toProduct(p), description: p.description || '' }))
}
