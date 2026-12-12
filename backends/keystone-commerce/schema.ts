// Keystone lists = the Admin UI (step 5 "Admin" plugin) + the database schema.
// Business rules live in src/services and do not import Keystone.
import { list } from '@keystone-6/core'
import { allowAll, denyAll } from '@keystone-6/core/access'
import { integer, password, relationship, select, text, timestamp } from '@keystone-6/core/fields'
import { env } from './src/env.ts'

type Session = { itemId: string } | undefined
const isAdmin = ({ session }: { session?: Session }) => Boolean(session?.itemId)

/** Admin-only list: the public store API goes through src/http, never through GraphQL. */
const adminOnly = {
  operation: { query: isAdmin, create: isAdmin, update: isAdmin, delete: isAdmin },
}

export const ORDER_STATUSES = [
  { label: 'Chờ thanh toán', value: 'pending' },
  { label: 'Đã thanh toán', value: 'paid' },
  { label: 'Đã giao', value: 'fulfilled' },
  { label: 'Đã huỷ', value: 'cancelled' },
  { label: 'Đã hoàn tiền', value: 'refunded' },
] as const

export const lists = {
  User: list({
    access: adminOnly,
    ui: { labelField: 'email' },
    fields: {
      name: text({ validation: { isRequired: true } }),
      email: text({ validation: { isRequired: true }, isIndexed: 'unique' }),
      password: password({ validation: { isRequired: true } }),
      createdAt: timestamp({ defaultValue: { kind: 'now' } }),
    },
  }),

  Product: list({
    access: {
      operation: { query: allowAll, create: isAdmin, update: isAdmin, delete: isAdmin },
      // Visitors (GraphQL without a session) only see products that are for sale.
      filter: { query: ({ session }) => (isAdmin({ session }) ? true : { status: { equals: 'active' } }) },
    },
    ui: {
      listView: { initialColumns: ['name', 'price', 'currency', 'stock', 'status'], initialSort: { field: 'sortOrder', direction: 'ASC' } },
    },
    fields: {
      name: text({ validation: { isRequired: true } }),
      slug: text({ isIndexed: 'unique', validation: { isRequired: true, match: { regex: /^[a-z0-9]+(?:-[a-z0-9]+)*$/, explanation: 'chữ thường, số và dấu gạch ngang' } } }),
      description: text({ ui: { displayMode: 'textarea' } }),
      price: integer({
        validation: { isRequired: true, min: 0 },
        ui: { description: 'Đơn vị nhỏ nhất của tiền tệ: cent với USD (1999 = $19.99), đồng với VND.' },
      }),
      currency: text({ defaultValue: env.currency, validation: { isRequired: true, length: { min: 3, max: 3 } } }),
      image: text({ ui: { description: 'URL ảnh (https). Sau này lưu trên R2.' } }),
      stock: integer({ validation: { min: 0 }, ui: { description: 'Để trống = không giới hạn.' } }),
      status: select({
        type: 'enum',
        options: [
          { label: 'Nháp', value: 'draft' },
          { label: 'Đang bán', value: 'active' },
          { label: 'Ngừng bán', value: 'archived' },
        ],
        defaultValue: 'draft',
        validation: { isRequired: true },
        ui: { displayMode: 'segmented-control' },
      }),
      sortOrder: integer({ defaultValue: 0 }),
      createdAt: timestamp({ defaultValue: { kind: 'now' } }),
    },
  }),

  Order: list({
    access: { operation: { query: isAdmin, create: denyAll, update: isAdmin, delete: isAdmin } },
    ui: {
      labelField: 'code',
      hideCreate: true,
      listView: { initialColumns: ['code', 'status', 'email', 'total', 'currency', 'createdAt'], initialSort: { field: 'createdAt', direction: 'DESC' } },
    },
    fields: {
      code: text({ isIndexed: 'unique', validation: { isRequired: true }, ui: { itemView: { fieldMode: 'read' } } }),
      status: select({ type: 'enum', options: [...ORDER_STATUSES], defaultValue: 'pending', validation: { isRequired: true } }),
      email: text(),
      currency: text({ ui: { itemView: { fieldMode: 'read' } } }),
      total: integer({ validation: { isRequired: true }, ui: { itemView: { fieldMode: 'read' } } }),
      items: relationship({ ref: 'OrderItem.order', many: true, ui: { displayMode: 'table', columns: ['name', 'quantity', 'unitPrice', 'lineTotal'], itemView: { fieldMode: 'read' } } }),
      accessToken: text({ ui: { createView: { fieldMode: 'hidden' }, itemView: { fieldMode: 'hidden' }, listView: { fieldMode: 'hidden' } } }),
      paymentProvider: text({ ui: { itemView: { fieldMode: 'read' } } }),
      paymentSessionId: text({ isIndexed: true, ui: { itemView: { fieldMode: 'read' } } }),
      paymentRef: text({ ui: { itemView: { fieldMode: 'read' }, description: 'Stripe PaymentIntent id' } }),
      createdAt: timestamp({ defaultValue: { kind: 'now' }, ui: { itemView: { fieldMode: 'read' } } }),
      paidAt: timestamp({ ui: { itemView: { fieldMode: 'read' } } }),
    },
  }),

  OrderItem: list({
    access: { operation: { query: isAdmin, create: denyAll, update: denyAll, delete: isAdmin } },
    ui: { hideNavigation: true, hideCreate: true },
    fields: {
      order: relationship({ ref: 'Order.items' }),
      product: relationship({ ref: 'Product' }),
      name: text({ validation: { isRequired: true } }),
      unitPrice: integer({ validation: { isRequired: true } }),
      quantity: integer({ validation: { isRequired: true, min: 1 } }),
      lineTotal: integer({ validation: { isRequired: true } }),
    },
  }),
}
