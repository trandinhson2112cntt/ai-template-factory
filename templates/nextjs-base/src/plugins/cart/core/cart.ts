import type { CartLine, CartState, StoreProduct } from "./types";

export const MAX_QUANTITY = 99;
export const emptyCart = (): CartState => ({ version: 1, lines: [] });

export type CartAction =
  | { type: "add"; product: StoreProduct; quantity?: number }
  | { type: "set"; productId: string; quantity: number }
  | { type: "remove"; productId: string }
  | { type: "clear" }
  | { type: "replace"; state: CartState };

const cap = (q: number, max: number | null) => Math.max(0, Math.min(q, MAX_QUANTITY, max ?? MAX_QUANTITY));

export function cartReducer(state: CartState, action: CartAction): CartState {
  switch (action.type) {
    case "add": {
      const p = action.product;
      const add = action.quantity ?? 1;
      const existing = state.lines.find((l) => l.productId === p.id);
      if (existing) return cartReducer(state, { type: "set", productId: p.id, quantity: existing.quantity + add });
      const line: CartLine = { productId: p.id, name: p.name, price: p.price, currency: p.currency, image: p.image, quantity: cap(add, p.stock), maxQuantity: p.stock };
      return line.quantity > 0 ? { ...state, lines: [...state.lines, line] } : state;
    }
    case "set":
      return {
        ...state,
        lines: state.lines
          .map((l) => (l.productId === action.productId ? { ...l, quantity: cap(Math.floor(action.quantity), l.maxQuantity) } : l))
          .filter((l) => l.quantity > 0),
      };
    case "remove":
      return { ...state, lines: state.lines.filter((l) => l.productId !== action.productId) };
    case "clear":
      return emptyCart();
    case "replace":
      return isCartState(action.state) ? action.state : state;
  }
}

/** Refresh names, prices and stock from the latest product list; drop products no longer for sale. */
export function syncWithProducts(state: CartState, products: StoreProduct[]): CartState {
  const byId = new Map(products.map((p) => [p.id, p]));
  const lines = state.lines.flatMap((l) => {
    const p = byId.get(l.productId);
    if (!p) return [];
    const quantity = cap(l.quantity, p.stock);
    return quantity > 0 ? [{ ...l, name: p.name, price: p.price, currency: p.currency, image: p.image, maxQuantity: p.stock, quantity }] : [];
  });
  return { ...state, lines };
}

export function cartTotals(state: CartState) {
  return {
    itemCount: state.lines.reduce((s, l) => s + l.quantity, 0),
    subtotal: state.lines.reduce((s, l) => s + l.price * l.quantity, 0),
    currency: state.lines[0]?.currency ?? null,
  };
}

export function isCartState(v: unknown): v is CartState {
  const s = v as CartState;
  return (
    !!s && s.version === 1 && Array.isArray(s.lines) &&
    s.lines.every((l) => typeof l?.productId === "string" && Number.isInteger(l.quantity) && l.quantity > 0 && Number.isFinite(l.price))
  );
}
