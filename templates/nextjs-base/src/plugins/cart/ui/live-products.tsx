"use client";
import * as React from "react";
import { Check, ShoppingBag } from "lucide-react";
import { MediaBox } from "@/components/blocks";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import type { Media } from "@/core/site";
import { formatMoney, type StoreProduct } from "../core";
import { useCart } from "./provider";

type Placeholder = { title: string; description?: string; price?: string; media?: Media };

export function LiveProducts({ gridClassName, placeholders }: { gridClassName: string; placeholders: Placeholder[] }) {
  const { products, labels } = useCart();
  const live = products.status === "ready" && products.products.length > 0;
  return (
    <>
      <div className={gridClassName} data-cart-grid={live ? "live" : products.status}>
        {live
          ? products.products.map((p) => <ProductCard key={p.id} product={p} />)
          : placeholders.map((p, i) => <PlaceholderCard key={i} item={p} loading={products.status === "loading"} />)}
      </div>
      {!live && products.status !== "loading" && (
        <p className="type-small text-muted-foreground" data-cart-notice>
          {products.status === "error" ? labels.loadFailed : labels.notConnected}
        </p>
      )}
    </>
  );
}

function ProductCard({ product }: { product: StoreProduct }) {
  const { dispatch, labels, locale, state } = useCart();
  const [justAdded, setJustAdded] = React.useState(false);
  const inCart = state.lines.find((l) => l.productId === product.id)?.quantity ?? 0;
  const soldOut = product.stock !== null && product.stock <= inCart;
  React.useEffect(() => {
    if (!justAdded) return;
    const t = setTimeout(() => setJustAdded(false), 1200);
    return () => clearTimeout(t);
  }, [justAdded]);
  return (
    <Card className="gap-3 p-4" data-product-id={product.id}>
      <MediaBox media={{ src: product.image ?? undefined, alt: product.name, aspect: "1/1" }} />
      <div className="flex items-start justify-between gap-2">
        <CardTitle className="type-body font-semibold">{product.name}</CardTitle>
        <span className="type-body font-semibold tabular-nums">{formatMoney(product.price, product.currency, locale)}</span>
      </div>
      {product.description && <CardDescription>{product.description}</CardDescription>}
      <Button
        size="sm"
        className="mt-auto w-full"
        disabled={soldOut}
        onClick={() => {
          dispatch({ type: "add", product });
          setJustAdded(true);
        }}
      >
        {justAdded ? <Check aria-hidden /> : <ShoppingBag aria-hidden />}
        {product.stock === 0 ? labels.soldOut : justAdded ? labels.added : labels.addToCart}
      </Button>
    </Card>
  );
}

function PlaceholderCard({ item, loading }: { item: Placeholder; loading: boolean }) {
  const { labels } = useCart();
  return (
    <Card className={loading ? "gap-3 p-4 animate-pulse" : "gap-3 p-4"}>
      <MediaBox media={item.media ?? { alt: item.title, aspect: "1/1" }} />
      <div className="flex items-start justify-between gap-2">
        <CardTitle className="type-body font-semibold">{item.title}</CardTitle>
        {item.price && <span className="type-body font-semibold">{item.price}</span>}
      </div>
      {item.description && <CardDescription>{item.description}</CardDescription>}
      <Button size="sm" className="mt-auto w-full" disabled title={labels.notConnected}>
        <ShoppingBag aria-hidden />
        {labels.addToCart}
      </Button>
    </Card>
  );
}
