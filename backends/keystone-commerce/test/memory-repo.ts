import type { PricedProduct } from '../src/services/cart.ts'
import type { OrderRecord, StoreRepo } from '../src/services/orders.ts'

export function memoryRepo(products: PricedProduct[]): StoreRepo & { orders: Map<string, OrderRecord>; products: PricedProduct[] } {
  const orders = new Map<string, OrderRecord>()
  let n = 0
  return {
    orders,
    products,
    async productsByIds(ids) {
      return products.filter(p => ids.includes(p.id))
    },
    async createOrder({ code, email, cart, accessToken }) {
      const o: OrderRecord = {
        id: `o${++n}`, code, status: 'pending', email, currency: cart.currency, total: cart.total, accessToken,
        paymentProvider: null, paymentSessionId: null, paymentRef: null, createdAt: new Date().toISOString(),
        items: cart.lines.map(l => ({ productId: l.product.id, name: l.product.name, unitPrice: l.unitPrice, quantity: l.quantity, lineTotal: l.lineTotal })),
      }
      orders.set(o.id, o)
      return o
    },
    async setPaymentSession(id, provider, sessionId) {
      Object.assign(orders.get(id)!, { paymentProvider: provider, paymentSessionId: sessionId })
    },
    async getOrder(id) {
      return orders.get(id) ?? null
    },
    async markPaid(id, { paymentRef }) {
      const o = orders.get(id)
      if (!o || o.status !== 'pending') return false
      Object.assign(o, { status: 'paid', paymentRef })
      for (const it of o.items) {
        const p = products.find(p => p.id === it.productId)
        if (p && p.stock !== null) p.stock -= it.quantity
      }
      return true
    },
    async markCancelled(id) {
      const o = orders.get(id)
      if (!o || o.status !== 'pending') return false
      o.status = 'cancelled'
      return true
    },
  }
}

export const sampleProducts = (): PricedProduct[] => [
  { id: 'p1', name: 'Beans', slug: 'beans', price: 1500, currency: 'usd', stock: 5, status: 'active', image: null },
  { id: 'p2', name: 'Phin', slug: 'phin', price: 700, currency: 'usd', stock: null, status: 'active', image: 'https://example.com/phin.jpg' },
  { id: 'p3', name: 'Old', slug: 'old', price: 100, currency: 'usd', stock: null, status: 'archived', image: null },
  { id: 'p4', name: 'Yen', slug: 'yen', price: 100, currency: 'jpy', stock: null, status: 'active', image: null },
]
