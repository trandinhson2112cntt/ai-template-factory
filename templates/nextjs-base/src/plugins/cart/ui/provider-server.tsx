// Server wrapper: reads the site language here so site.json is not shipped to the browser.
import type { ReactNode } from "react";
import { site } from "@/content/load";
import { CartClientProvider } from "./provider";

export function CartProvider({ children }: { children: ReactNode }) {
  return <CartClientProvider language={site.meta.language}>{children}</CartClientProvider>;
}
