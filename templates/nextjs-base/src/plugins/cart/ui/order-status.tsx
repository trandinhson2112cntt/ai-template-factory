"use client";
import * as React from "react";
import NextLink from "next/link";
import { useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { formatMoney, type PublicOrder } from "../core";
import { useCart } from "./provider";

/** /checkout/success?order=..&token=..  The webhook may land a few seconds after the redirect, so poll briefly. */
export function OrderStatus() {
  const params = useSearchParams();
  const { client, dispatch, labels, locale } = useCart();
  const [order, setOrder] = React.useState<PublicOrder | null>(null);
  const [missing, setMissing] = React.useState(false);
  const id = params.get("order");
  const token = params.get("token");

  React.useEffect(() => {
    if (!client || !id || !token) return setMissing(true);
    let alive = true;
    let tries = 0;
    const tick = async () => {
      try {
        const o = await client.order(id, token);
        if (!alive) return;
        setOrder(o);
        if (o.status === "paid" || o.status === "fulfilled") dispatch({ type: "clear" });
        else if (o.status === "pending" && ++tries < 15) setTimeout(tick, 2000);
      } catch {
        if (alive) setMissing(true);
      }
    };
    tick();
    return () => {
      alive = false;
    };
  }, [client, id, token, dispatch]);

  if (missing) return <p className="type-body text-muted-foreground">{labels.orderNotFound}</p>;
  if (!order) return <p className="type-body text-muted-foreground">…</p>;
  const msg = order.status === "pending" ? labels.orderPending : order.status === "cancelled" ? labels.orderCancelled : labels.orderPaid;
  return (
    <Card className="w-full max-w-xl gap-4 p-6 text-left" data-order-status={order.status}>
      <p className="type-h4">{msg}</p>
      <p className="type-small text-muted-foreground">
        {labels.orderCode}: <span className="font-mono">{order.code}</span>
      </p>
      <ul className="flex flex-col gap-2">
        {order.items.map((i, k) => (
          <li key={k} className="flex justify-between type-body">
            <span>{i.name} × {i.quantity}</span>
            <span className="tabular-nums">{formatMoney(i.lineTotal, order.currency, locale)}</span>
          </li>
        ))}
      </ul>
      <div className="flex justify-between border-t border-border pt-3 type-body font-semibold">
        <span>{labels.total}</span>
        <span className="tabular-nums">{formatMoney(order.total, order.currency, locale)}</span>
      </div>
      <Button asChild variant="outline" className="self-start">
        <NextLink href="/">{labels.continueShopping}</NextLink>
      </Button>
    </Card>
  );
}
