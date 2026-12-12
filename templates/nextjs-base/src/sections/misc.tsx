import { Check } from "lucide-react";
import { Actions, Body, FieldInput, FieldsForm, Icon, LinkButton, MediaBox, SectionHeading, SectionShell, gridCols } from "@/components/blocks";
import { Accordion, AccordionItem } from "@/components/ui/accordion";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { cn } from "@/lib/utils";
import type { SectionProps } from "./types";

export function Stats({ section }: SectionProps) {
  const c = section.content;
  const items = c.items ?? [];
  const split = section.layout.alignment === "split";
  const counters = (
    <dl className={cn(split ? "grid grid-cols-1 gap-[var(--section-gap)] sm:grid-cols-2" : gridCols(section.layout.columns), "w-full gap-[var(--section-gap)]")}>
      {items.map((it, i) => (
        <div key={i} className={cn("flex flex-col-reverse gap-1", !split && section.layout.alignment === "center" && "items-center")}>
          <dt className="type-small text-muted-foreground">{it.label ?? it.description}</dt>
          <dd className="flex items-center gap-2 type-h2">
            {it.icon && <Icon name={it.icon} className="size-6 text-primary" />}
            {it.value ?? it.title}
          </dd>
        </div>
      ))}
    </dl>
  );
  return (
    <SectionShell section={section}>
      {c.actions?.length && split ? (
        <>
          <Actions actions={c.actions} className="justify-center self-center" />
          <Separator />
        </>
      ) : null}
      {split ? (
        <div className="grid w-full items-center gap-[var(--section-gap)] text-left md:grid-cols-2">
          <div className="flex flex-col gap-3">
            <SectionHeading eyebrow={c.eyebrow} title={c.title} subtitle={c.subtitle} />
            <Body text={c.body} />
          </div>
          {counters}
        </div>
      ) : (
        <>
          <SectionHeading eyebrow={c.eyebrow} title={c.title} subtitle={c.subtitle} align={section.layout.alignment === "center" ? "center" : "start"} />
          {counters}
          <Actions actions={c.actions} />
        </>
      )}
    </SectionShell>
  );
}

export function Pricing({ section }: SectionProps) {
  const c = section.content;
  return (
    <SectionShell section={section}>
      <SectionHeading eyebrow={c.eyebrow} title={c.title} subtitle={c.subtitle} align="center" />
      <div className={cn(gridCols(section.layout.columns, 4), "w-full items-stretch gap-[var(--section-gap)] text-left")}>
        {(c.items ?? []).map((it, i) => (
          <Card key={i} className={cn(it.highlighted && "border-2 border-primary shadow-2")}>
            <CardHeader>
              <div className="flex items-center justify-between gap-2">
                <CardTitle>{it.title}</CardTitle>
                {it.highlighted && <Badge variant="default">{it.label ?? "Popular"}</Badge>}
              </div>
              {it.description && <CardDescription>{it.description}</CardDescription>}
            </CardHeader>
            <p className="flex items-baseline gap-1">
              <span className="type-h1">{it.price}</span>
              {it.period && <span className="type-small text-muted-foreground">/{it.period}</span>}
            </p>
            <ul className="flex flex-col gap-2">
              {(it.features ?? []).map((f, j) => (
                <li key={j} className="flex items-start gap-2 type-small"><Check className="mt-0.5 size-4 shrink-0 text-primary" />{f}</li>
              ))}
            </ul>
            <CardFooter>
              <LinkButton link={{ label: "Choose", href: "#", ...it.cta, variant: it.highlighted ? "primary" : "outline" }} className="w-full" />
            </CardFooter>
          </Card>
        ))}
      </div>
    </SectionShell>
  );
}

export function Faq({ section }: SectionProps) {
  const c = section.content;
  const split = section.layout.alignment === "split" || section.layout.columns.wide > 1;
  return (
    <SectionShell section={section} innerClassName={split ? "lg:grid lg:grid-cols-[1fr_2fr] lg:items-start" : undefined}>
      <SectionHeading eyebrow={c.eyebrow} title={c.title} subtitle={c.subtitle} align={!split && section.layout.alignment === "center" ? "center" : "start"} className="text-left" />
      <Accordion className="w-full max-w-3xl text-left">
        {(c.items ?? []).map((it, i) => (
          <AccordionItem key={i} title={it.title} name={section.id}>{it.description}</AccordionItem>
        ))}
      </Accordion>
    </SectionShell>
  );
}

export function CallToAction({ section }: SectionProps) {
  const c = section.content;
  const center = section.layout.alignment !== "start" && section.layout.alignment !== "split";
  return (
    <SectionShell section={section}>
      <div className={cn("flex w-full flex-col gap-6", center ? "items-center text-center" : "text-left md:flex-row md:items-center md:justify-between")}>
        <SectionHeading eyebrow={c.eyebrow} title={c.title} subtitle={c.subtitle} align={center ? "center" : "start"} />
        <Actions actions={c.actions} className={center ? "justify-center" : undefined} />
      </div>
      {c.media && <MediaBox media={c.media} />}
    </SectionShell>
  );
}

export function Newsletter({ section }: SectionProps) {
  const c = section.content;
  const email = c.fields?.find((f) => f.type === "email") ?? { name: "email", label: "Email", type: "email" as const, placeholder: "you@example.com" };
  const submit = c.actions?.[0];
  return (
    <SectionShell section={section}>
      <SectionHeading eyebrow={c.eyebrow} title={c.title} subtitle={c.subtitle} align={section.layout.alignment === "center" ? "center" : "start"} />
      <form className="flex w-full max-w-md flex-col gap-3 sm:flex-row" action={submit?.href ?? "#"}>
        <FieldInput field={email} className="h-11" />
        <Button type="submit" size="lg">{submit?.label ?? "Subscribe"}</Button>
      </form>
      {c.legal && <p className="type-caption text-muted-foreground">{c.legal}</p>}
    </SectionShell>
  );
}

/** contact and form roles: heading (+ details) beside a form built from content.fields. */
export function FormSection({ section }: SectionProps) {
  const c = section.content;
  const split = section.layout.alignment === "split" || section.layout.columns.wide > 1;
  return (
    <SectionShell section={section} innerClassName={split ? "md:grid md:grid-cols-2 md:items-start" : "max-w-2xl"}>
      <div className="flex flex-col gap-4 text-left">
        <SectionHeading eyebrow={c.eyebrow} title={c.title} subtitle={c.subtitle} />
        <Body text={c.body} className="text-muted-foreground" />
        {(c.items ?? []).map((it, i) => (
          <p key={i} className="flex items-center gap-3 type-body"><Icon name={it.icon ?? "circle"} className="size-5 text-primary" />{it.title ?? it.value}</p>
        ))}
      </div>
      <Card className="w-full"><CardContent><FieldsForm fields={c.fields ?? []} submit={c.actions?.[0]} /></CardContent></Card>
    </SectionShell>
  );
}

export function RichContent({ section }: SectionProps) {
  const c = section.content;
  const split = !!c.media && section.layout.alignment === "split";
  return (
    <SectionShell section={section} innerClassName={split ? "md:grid md:grid-cols-2 md:items-center" : undefined}>
      <article className="flex flex-col gap-5 text-left">
        <SectionHeading eyebrow={c.eyebrow} title={c.title} subtitle={c.subtitle} />
        <Body text={c.body} />
        <Actions actions={c.actions} size="md" />
      </article>
      {c.media && <MediaBox media={c.media} />}
    </SectionShell>
  );
}

/** Fallback for role "other" and for any role without a component: shows everything it got. */
export function Generic({ section }: SectionProps) {
  const c = section.content;
  return (
    <SectionShell section={section}>
      <SectionHeading eyebrow={c.eyebrow} title={c.title} subtitle={c.subtitle} align={section.layout.alignment === "center" ? "center" : "start"} />
      <Body text={c.body} />
      {c.media && <MediaBox media={c.media} />}
      {!!c.items?.length && (
        <div className={cn(gridCols(section.layout.columns), "w-full gap-[var(--section-gap)] text-left")}>
          {c.items.map((it, i) => (
            <Card key={i}>
              <CardTitle>{it.title ?? it.value}</CardTitle>
              {(it.description ?? it.label) && <CardDescription>{it.description ?? it.label}</CardDescription>}
            </Card>
          ))}
        </div>
      )}
      {c.fields?.length ? <FieldsForm fields={c.fields} submit={c.actions?.[0]} className="max-w-md" /> : <Actions actions={c.actions} />}
    </SectionShell>
  );
}
