// Pure cart pricing. No Keystone, no Prisma, no Stripe: the same rules can run on
// Cloudflare Workers + D1 later (roadmap: "service layer separate from Keystone").

export interface CartLineInput {
  productId: string
  quantity: number
}

/** What pricing needs to know about a product. */
export interface PricedProduct {
  id: string
  name: string
  slug: string
  /** Smallest currency unit (cents). */
  price: number
  currency: string
  stock: number | null
  status: string
  image: string | null
}

export interface PricedLine {
  product: PricedProduct
  quantity: number
  unitPrice: number
  lineTotal: number
}

export interface PricedCart {
  currency: string
  lines: PricedLine[]
  subtotal: number
  total: number
  itemCount: number
}

export class CartError extends Error {
  code: string
  status: number
  constructor(code: string, message: string, status = 400) {
    super(message)
    this.code = code
    this.status = status
  }
}

export const MAX_LINES = 50
export const MAX_QUANTITY = 99

/** Shape check for untrusted JSON. Merges duplicate product ids. */
export function parseCartInput(body: unknown): CartLineInput[] {
  const items = (body as { items?: unknown })?.items
  if (!Array.isArray(items) || items.length === 0) throw new CartError('empty_cart', 'Cart is empty')
  if (items.length > MAX_LINES) throw new CartError('too_many_lines', `At most ${MAX_LINES} different products`)
  const merged = new Map<string, number>()
  for (const raw of items) {
    const productId = (raw as CartLineInput)?.productId
    const quantity = (raw as CartLineInput)?.quantity
    if (typeof productId !== 'string' || !productId || productId.length > 64) throw new CartError('bad_item', 'Each item needs a productId')
    if (!Number.isInteger(quantity) || quantity < 1) throw new CartError('bad_quantity', 'Quantity must be a whole number of at least 1')
    merged.set(productId, (merged.get(productId) ?? 0) + quantity)
  }
  return [...merged].map(([productId, quantity]) => {
    if (quantity > MAX_QUANTITY) throw new CartError('bad_quantity', `At most ${MAX_QUANTITY} of one product`)
    return { productId, quantity }
  })
}

/**
 * Prices a cart from the database's products, never from prices the client sent.
 * Throws CartError when a product is missing, not for sale, in another currency, or out of stock.
 */
export function priceCart(input: CartLineInput[], products: PricedProduct[], currency: string): PricedCart {
  const byId = new Map(products.map(p => [p.id, p]))
  const lines = input.map(({ productId, quantity }) => {
    const product = byId.get(productId)
    if (!product || product.status !== 'active') throw new CartError('unavailable', `Product ${productId} is not for sale`, 409)
    if (product.currency.toLowerCase() !== currency) throw new CartError('currency', `${product.name} is priced in ${product.currency}, the store uses ${currency}`, 409)
    if (product.stock !== null && product.stock < quantity) {
      throw new CartError('out_of_stock', product.stock === 0 ? `${product.name} is sold out` : `Only ${product.stock} left of ${product.name}`, 409)
    }
    return { product, quantity, unitPrice: product.price, lineTotal: product.price * quantity }
  })
  const subtotal = lines.reduce((s, l) => s + l.lineTotal, 0)
  return { currency, lines, subtotal, total: subtotal, itemCount: lines.reduce((s, l) => s + l.quantity, 0) }
}

/** Only redirect back to sites we know, so checkout can't be used as an open redirect. */
export function checkReturnUrl(url: unknown, allowedOrigins: string[]): string {
  if (typeof url !== 'string') throw new CartError('bad_return_url', 'successUrl and cancelUrl are required')
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    throw new CartError('bad_return_url', 'Return URL is not a valid URL')
  }
  if (!allowedOrigins.includes(parsed.origin)) {
    throw new CartError('bad_return_url', `Origin ${parsed.origin} is not in STORE_ALLOWED_ORIGINS`)
  }
  return parsed.toString()
}
