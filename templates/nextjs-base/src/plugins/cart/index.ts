// Cart plugin: add-to-cart on product grids, /cart, Stripe Checkout (test mode), order status page.
// core/ = platform-neutral (types, reducer, money, API client) -> reusable by an Expo app.
// ui/   = web (React context + localStorage, shadcn components, Next.js pages).
// plugin.json = metadata the Studio app reads without running TypeScript.
import type { TemplatePlugin } from "../types";
import meta from "./plugin.json";
import { CartProvider } from "./ui/provider-server";
import { ProductGridWithCart } from "./ui/product-grid";

const cart = {
  ...meta,
  Provider: CartProvider,
  sections: { product_grid: ProductGridWithCart },
} satisfies TemplatePlugin;

export default cart;
