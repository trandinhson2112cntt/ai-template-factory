"use client";
import * as React from "react";
import NextLink from "next/link";
import { Minus, Plus, Trash2 } from "lucide-react";
import { MediaBox } from "@/components/blocks";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/input";
import { formatMoney, StoreApiError } from "../core";
import { useCart } from "./provider";

export function CartView() {
  const { state, dispatch, totals, client, labels, locale } = useCart();
  const [email, setEmail] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const money = (n: number) => formatMoney(n, totals.currency ?? "usd", locale);

  async function checkout(e: React.FormEvent) {
    e.preventDefault();
    if (!client) return setError(labels.notConnected);
    setBusy(true);
    setError(null);
    try {
      const here = window.location.origin;
      const r = await client.checkout({
        items: state.lines.map((l) => ({ productId: l.productId, quantity: l.quantity })),
        email: email || undefined,
        successUrl: `${here}/checkout/success`,
        cancelUrl: `${here}/cart`,
      });
      window.location.assign(r.checkoutUrl);
    } catch (err) {
      setError(err instanceof StoreApiError ? err.message : String(err));
      setBusy(false);
    }
  }

  if (state.lines.length === 0)
    return (
      <div className="flex flex-col items-start gap-4" data-cart-empty>
        <p className="type-body text-muted-foreground">{labels.emptyCart}</p>
        <Button asChild variant="outline">
          <NextLink href="/">{labels.continueShopping}</NextLink>
        </Button>
      </div>
    );

  return (
    <div className="grid w-full gap-8 text-left lg:grid-cols-[1fr_360px]">
      <ul className="flex flex-col divide-y divide-border">
        {state.lines.map((l) => (
          <li key={l.productId} className="flex items-center gap-4 py-4" data-cart-line={l.productId}>
            <MediaBox media={{ src: l.image ?? undefined, alt: l.name, aspect: "1/1" }} className="w-20 shrink-0" />
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <span className="type-body font-semibold">{l.name}</span>
              <span className="type-small text-muted-foreground tabular-nums">{formatMoney(l.price, l.currency, locale)}</span>
            </div>
            <div className="flex items-center gap-1" aria-label={labels.quantity}>
              <Button size="icon" variant="ghost" aria-label="-" onClick={() => dispatch({ type: "set", productId: l.productId, quantity: l.quantity - 1 })}>
                <Minus />
              </Button>
              <span className="w-8 text-center tabular-nums" data-qty>{l.quantity}</span>
              <Button
                size="icon"
                variant="ghost"
                aria-label="+"
                disabled={l.maxQuantity !== null && l.quantity >= l.maxQuantity}
                onClick={() => dispatch({ type: "set", productId: l.productId, quantity: l.quantity + 1 })}
              >
                <Plus />
              </Button>
            </div>
            <span className="w-24 text-right type-body font-semibold tabular-nums">{formatMoney(l.price * l.quantity, l.currency, locale)}</span>
            <Button size="icon" variant="ghost" aria-label={labels.remove} onClick={() => dispatch({ type: "remove", productId: l.productId })}>
              <Trash2 />
            </Button>
          </li>
        ))}
      </ul>
      <Card className="h-fit gap-4 p-5">
        <form onSubmit={checkout} className="flex flex-col gap-4">
          <div className="flex justify-between type-body">
            <span>{labels.subtotal}</span>
            <span className="font-semibold tabular-nums" data-cart-subtotal>{money(totals.subtotal)}</span>
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="cart-email">{labels.email}</Label>
            <Input id="cart-email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <Button type="submit" size="lg" disabled={busy || !client}>
            {busy ? labels.redirecting : labels.checkout}
          </Button>
          {error && <p className="type-small text-destructive" role="alert">{error}</p>}
          <p className="type-small text-muted-foreground">{client ? labels.testMode : labels.notConnected}</p>
        </form>
      </Card>
    </div>
  );
}
