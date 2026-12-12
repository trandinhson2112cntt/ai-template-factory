import { Suspense } from "react";
import type { Metadata } from "next";
import { site } from "@/content/load";
import { cartLabels } from "@/plugins/cart/ui/labels";
import { OrderStatus } from "@/plugins/cart/ui/order-status";
import { PluginPage } from "@/plugins/cart/ui/page-shell";

const labels = cartLabels(site.meta.language);
export const metadata: Metadata = { title: labels.orderCode, robots: { index: false } };

export default function CheckoutSuccessPage() {
  return (
    <PluginPage plugin="cart" title={labels.checkout}>
      <Suspense>
        <OrderStatus />
      </Suspense>
    </PluginPage>
  );
}
