// Platform-neutral cart types. Nothing in core/ imports React DOM, Next.js or
// browser globals, so an Expo app can reuse it with its own ui/ and storage.

/** A product as the store API returns it (GET /api/store/products). Prices in the smallest currency unit. */
export interface StoreProduct {
  id: string;
  name: string;
  slug: string;
  description: string;
  price: number;
  currency: string;
  stock: number | null;
  image: string | null;
}

export interface CartLine {
  productId: string;
  name: string;
  price: number;
  currency: string;
  image: string | null;
  quantity: number;
  /** Known stock when added; the server re-checks at checkout. */
  maxQuantity: number | null;
}

export interface CartState {
  version: 1;
  lines: CartLine[];
}

export interface CheckoutResult {
  orderId: string;
  code: string;
  token: string;
  checkoutUrl: string;
  total: number;
  currency: string;
}

export interface PublicOrder {
  id: string;
  code: string;
  status: "pending" | "paid" | "cancelled" | "fulfilled" | "refunded";
  email: string | null;
  currency: string;
  total: number;
  createdAt: string;
  items: { productId: string | null; name: string; unitPrice: number; quantity: number; lineTotal: number }[];
}

/** Where the cart is kept between visits: localStorage on web, AsyncStorage on Expo. */
export interface CartStorage {
  load(): CartState | null | Promise<CartState | null>;
  save(state: CartState): void | Promise<void>;
}
