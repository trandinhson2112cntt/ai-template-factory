"use client";
// Web side of the cart: React context + localStorage. The rules are in ../core.
import * as React from "react";
import NextLink from "next/link";
import { usePathname } from "next/navigation";
import { ShoppingBag } from "lucide-react";
import { cartReducer, cartTotals, createStoreClient, emptyCart, isCartState, syncWithProducts, type CartAction, type CartState, type StoreClient, type StoreProduct } from "../core";
import { cartLabels } from "./labels";

/** Inlined at build time by Next.js. Empty = no backend (preview shows the AI's placeholder products). */
const STORE_API_URL = process.env.NEXT_PUBLIC_STORE_API_URL ?? "";
const STORAGE_KEY = "studio-cart:v1";

type ProductsState = { status: "off" | "loading" | "ready" | "error"; products: StoreProduct[]; error?: string };

interface CartContextValue {
  state: CartState;
  dispatch: (a: CartAction) => void;
  totals: ReturnType<typeof cartTotals>;
  client: StoreClient | null;
  products: ProductsState;
  labels: ReturnType<typeof cartLabels>;
  locale: string;
}

const CartContext = React.createContext<CartContextValue | null>(null);

export function useCart() {
  const v = React.useContext(CartContext);
  if (!v) throw new Error("useCart must be used inside the Cart plugin provider (enable \"cart\" in site.json plugins)");
  return v;
}

export function CartClientProvider({ children, language }: { children: React.ReactNode; language: string }) {
  const [state, dispatch] = React.useReducer(cartReducer, undefined, emptyCart);
  const [loaded, setLoaded] = React.useState(false);
  const client = React.useMemo(() => (STORE_API_URL ? createStoreClient(STORE_API_URL) : null), []);
  const [products, setProducts] = React.useState<ProductsState>({ status: client ? "loading" : "off", products: [] });

  // Load after mount so server and client render the same first HTML.
  React.useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null");
      if (isCartState(saved)) dispatch({ type: "replace", state: saved });
    } catch {}
    setLoaded(true);
  }, []);

  React.useEffect(() => {
    if (loaded) localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }, [state, loaded]);

  // Other tabs.
  React.useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key !== STORAGE_KEY) return;
      try {
        const next = JSON.parse(e.newValue ?? "null");
        dispatch({ type: "replace", state: isCartState(next) ? next : emptyCart() });
      } catch {}
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  React.useEffect(() => {
    if (!client) return;
    let alive = true;
    client.products().then(
      (r) => alive && setProducts({ status: "ready", products: r.products }),
      (e: Error) => alive && setProducts({ status: "error", products: [], error: e.message }),
    );
    return () => {
      alive = false;
    };
  }, [client]);

  // Prices and stock always follow the store, not what was saved in the browser.
  React.useEffect(() => {
    if (loaded && products.status === "ready") dispatch({ type: "replace", state: syncWithProducts(state, products.products) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded, products]);

  const value = React.useMemo<CartContextValue>(
    () => ({ state, dispatch, totals: cartTotals(state), client, products, labels: cartLabels(language), locale: language }),
    [state, client, products, language],
  );

  return (
    <CartContext.Provider value={value}>
      {children}
      <CartButton />
    </CartContext.Provider>
  );
}

/** Floating cart button, so any generated navigation works without changes. */
function CartButton() {
  const { totals, labels } = useCart();
  const pathname = usePathname();
  if (pathname === "/cart" || pathname?.startsWith("/checkout")) return null;
  return (
    <NextLink
      href="/cart"
      aria-label={labels.cartLabel(totals.itemCount)}
      data-cart-button
      className="fixed right-5 bottom-5 z-50 flex h-14 items-center gap-2 rounded-[var(--radius-pill,999px)] bg-primary px-5 text-primary-foreground shadow-2 transition-transform hover:-translate-y-0.5"
    >
      <ShoppingBag className="size-5" aria-hidden />
      <span className="type-button tabular-nums">{totals.itemCount}</span>
    </NextLink>
  );
}
