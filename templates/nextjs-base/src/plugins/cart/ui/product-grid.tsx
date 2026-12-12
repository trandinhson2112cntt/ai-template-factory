// "product_grid" with add-to-cart. Server part keeps the AI's heading and layout;
// the client part swaps the placeholder items for the store's live products.
import { SectionHeading, SectionShell, gridCols } from "@/components/blocks";
import type { SectionProps } from "@/sections/types";
import { cn } from "@/lib/utils";
import { LiveProducts } from "./live-products";

export function ProductGridWithCart({ section }: SectionProps) {
  const c = section.content;
  return (
    <SectionShell section={section}>
      <SectionHeading eyebrow={c.eyebrow} title={c.title} subtitle={c.subtitle} align={section.layout.alignment === "center" ? "center" : "start"} />
      <LiveProducts
        gridClassName={cn(gridCols(section.layout.columns), "w-full gap-[var(--section-gap)] text-left")}
        placeholders={(c.items ?? []).map((it) => ({ title: it.title ?? "", description: it.description, price: it.price, media: it.media }))}
      />
    </SectionShell>
  );
}
