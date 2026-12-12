import type { Metadata } from "next";
import { site } from "@/content/load";
import { CartView } from "@/plugins/cart/ui/cart-view";
import { cartLabels } from "@/plugins/cart/ui/labels";
import { PluginPage } from "@/plugins/cart/ui/page-shell";

const labels = cartLabels(site.meta.language);
export const metadata: Metadata = { title: labels.cart, robots: { index: false } };

export default function CartPage() {
  return (
    <PluginPage plugin="cart" title={labels.cart}>
      <CartView />
    </PluginPage>
  );
}
