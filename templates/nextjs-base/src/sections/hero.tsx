import { ArrowUpRight, Search } from "lucide-react";
import { Actions, CodeCard, FieldInput, MediaBox, SectionHeading, SectionShell } from "@/components/blocks";
import { Button } from "@/components/ui/button";
import type { Item, Section } from "@/core/site";
import { cn } from "@/lib/utils";
import type { SectionProps } from "./types";
import { TopBar } from "./navigation";

/** Path / journey cards that sit on the hero (glass cards on a cover photo). */
function HeroCards({ items, onCover }: { items: Item[]; onCover: boolean }) {
  return (
    <div data-slot="items" className="grid w-full gap-3 md:grid-cols-[repeat(var(--cards),minmax(0,1fr))]" style={{ ["--cards" as string]: Math.min(4, items.length) }}>
      {items.map((it, i) => (
        <a
          key={i}
          data-slot="item"
          data-edit={`items.${i}`}
          href={it.href ?? it.cta?.href ?? "#"}
          className={cn(
            "relative flex min-h-28 flex-col items-center justify-center gap-1 rounded-[var(--radius-lg)] px-6 py-6 text-center transition",
            onCover ? "bg-white/25 backdrop-blur-md hover:bg-white/35" : "border bg-card text-card-foreground hover:shadow-2",
          )}
        >
          {(it.eyebrow ?? it.description) && <span className="type-body-lg font-light">{it.eyebrow ?? it.description}</span>}
          {it.title && <span className="type-h3">{it.title}</span>}
          <span className="absolute -bottom-1 -right-1 flex size-11 items-center justify-center rounded-full bg-primary text-primary-foreground">
            <ArrowUpRight className="size-5" aria-hidden />
          </span>
        </a>
      ))}
    </div>
  );
}

/**
 * Hero. Handles the common shapes the IR describes:
 *  - cover: full-bleed photo/video behind the content, big centred title, cards along the bottom
 *  - brand present: the nav bar shares the hero band (top bar rendered inside)
 *  - search field present: prominent search form as the main action
 *  - media + split/start alignment: two columns, text left, media right
 */
export default function Hero({ section, site }: SectionProps) {
  const c = section.content;
  if (c.background) return <CoverHero section={section} site={site} />;
  const split = (!!c.media || !!c.code) && section.layout.alignment !== "center";
  const search = c.fields?.find((f) => f.type === "search");
  const center = section.layout.alignment === "center";
  const m = section.layout.measured;
  return (
    <SectionShell section={section}>
      {c.brand && <TopBar section={section} site={site} actions={search ? c.actions : undefined} links={c.links} />}
      <div className={split ? "grid w-full items-center gap-[var(--section-gap)] text-left lg:grid-cols-2" : "flex w-full flex-col items-center gap-[var(--section-gap)]"}>
        <div className={`flex flex-col gap-6 ${center && !split ? "items-center" : ""}`}>
          <SectionHeading eyebrow={c.eyebrow} title={c.title} subtitle={c.subtitle} level={1} align={center && !split ? "center" : "start"} titleSize={m?.title_size} titleWeight={m?.title_weight} titleWidth={m?.title_width} />
          {search && (
            <form role="search" action="/search" className="flex w-full max-w-2xl items-center gap-0 rounded-[var(--radius-pill)] border-4 border-primary bg-card text-card-foreground shadow-1">
              <label htmlFor={`f-${search.name}`} className="sr-only">{search.label}</label>
              <FieldInput field={search} className="h-12 border-0 bg-transparent px-5 shadow-none focus-visible:ring-0" />
              <Button type="submit" size="icon" className="m-1 shrink-0 rounded-[var(--radius-pill)]" aria-label={search.label}>
                <Search />
              </Button>
            </form>
          )}
          {!search && <Actions actions={c.actions} className={center && !split ? "justify-center" : undefined} />}
        </div>
        {c.media && <MediaBox media={c.media} className="shadow-2" />}
        {!c.media && c.code && <CodeCard code={c.code} />}
        {!!c.items?.length && !split && <HeroCards items={c.items} onCover={false} />}
      </div>
    </SectionShell>
  );
}

/** Full-bleed media hero: title in the middle of the band, subtitle and cards along the bottom. */
function CoverHero({ section, site }: SectionProps) {
  const c = section.content;
  const m = section.layout.measured;
  const items = c.items ?? [];
  const withCards: Section = { ...section, layout: { ...section.layout, width: "full_bleed" } };
  return (
    <SectionShell section={withCards} innerClassName="max-w-none justify-between text-center items-center">
      {c.brand && <TopBar section={section} site={site} links={c.links} actions={c.actions} />}
      <div
        className={cn("flex flex-1 flex-col items-center justify-center gap-6", m?.title_top !== undefined && "lg:justify-start lg:pt-[var(--title-top)]")}
        style={m?.title_top !== undefined ? { ["--title-top" as string]: `${Math.max(0, m.title_top - 48)}px` } : undefined}
      >
        {c.eyebrow && <p data-slot="eyebrow" data-edit="eyebrow" className="type-small font-semibold uppercase tracking-wider">{c.eyebrow}</p>}
        {c.title && (
          <h1
            data-slot="title"
            data-edit="title"
            className={cn("max-w-4xl whitespace-pre-line text-balance type-h1 md:type-display", m?.title_size && "lg:text-[length:var(--title-size)] lg:leading-[0.88]", m?.title_width && "lg:max-w-[var(--title-w)]")}
            style={m?.title_size ? {
              ["--title-size" as string]: `${m.title_size}px`,
              ...(m.title_width ? { ["--title-w" as string]: `${m.title_width + 8}px` } : {}),
              ...(m.title_weight ? { fontWeight: m.title_weight } : {}),
            } : undefined}
          >
            {c.title}
          </h1>
        )}
        {!items.length && c.subtitle && <p data-slot="subtitle" data-edit="subtitle" className="max-w-2xl type-body-lg">{c.subtitle}</p>}
        {!items.length && <Actions actions={c.actions} className="justify-center" />}
      </div>
      {!!items.length && (
        <div className="flex w-full flex-col items-center gap-5">
          {c.subtitle && <p data-slot="subtitle" data-edit="subtitle" className="type-h2 font-medium">{c.subtitle}</p>}
          <HeroCards items={items} onCover />
          {!c.brand && <Actions actions={c.actions} className="justify-center" />}
        </div>
      )}
    </SectionShell>
  );
}
