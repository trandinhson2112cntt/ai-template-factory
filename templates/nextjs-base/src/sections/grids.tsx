// Repeating-item sections. Each reads content.items and lays them out with the
// IR's per-size-class columns (compact / regular / wide).
import { Quote, Star } from "lucide-react";
import { Actions, Icon, ItemLink, ItemsGrid, LinkButton, MediaBox, SectionHeading, titleProps, SectionShell } from "@/components/blocks";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import type { Item, Section } from "@/core/site";
import type { SectionProps } from "./types";

function Header({ section }: { section: Section }) {
  const c = section.content;
  return <SectionHeading eyebrow={c.eyebrow} title={c.title} subtitle={c.subtitle} {...titleProps(section)} align={section.layout.alignment === "center" ? "center" : "start"} />;
}

function Grid({ section, className, children, cap }: { section: Section; className?: string; children: React.ReactNode; cap?: number }) {
  return <ItemsGrid section={section} cap={cap} className={className}>{children}</ItemsGrid>;
}

export function Features({ section }: SectionProps) {
  const items = section.content.items ?? [];
  return (
    <SectionShell section={section}>
      <Header section={section} />
      <Grid section={section}>
        {items.map((it, i) => (
          <Card key={i} data-edit={`items.${i}`}>
            <CardHeader>
              <span className="flex size-10 items-center justify-center rounded-md bg-primary text-primary-foreground">
                <Icon name={it.icon ?? "sparkles"} className="size-5" />
              </span>
              <CardTitle><ItemLink item={it}>{it.title}</ItemLink></CardTitle>
              {it.description && <CardDescription>{it.description}</CardDescription>}
            </CardHeader>
            {it.media && <MediaBox media={it.media} edit={`items.${i}.media`} />}
          </Card>
        ))}
      </Grid>
      <Actions actions={section.content.actions} />
    </SectionShell>
  );
}

export function Steps({ section }: SectionProps) {
  const items = section.content.items ?? [];
  return (
    <SectionShell section={section}>
      <Header section={section} />
      <ItemsGrid section={section} as="ol">
        {items.map((it, i) => (
          <li key={i} data-edit={`items.${i}`} className="flex flex-col gap-3">
            <span className="flex size-10 items-center justify-center rounded-[var(--radius-pill)] border-2 border-primary type-h4">{i + 1}</span>
            <h3 className="type-h4">{it.title}</h3>
            {it.description && <p className="type-body text-muted-foreground">{it.description}</p>}
          </li>
        ))}
      </ItemsGrid>
      <Actions actions={section.content.actions} />
    </SectionShell>
  );
}

export function LogoCloud({ section }: SectionProps) {
  const items = section.content.items ?? [];
  return (
    <SectionShell section={section}>
      {section.content.title && <p className="type-small text-muted-foreground">{section.content.title}</p>}
      <div className="flex w-full flex-wrap items-center justify-center gap-x-10 gap-y-6">
        {items.map((it, i) => (
          <div key={i} data-edit={`items.${i}`} className="w-28 opacity-70 grayscale md:w-32">
            {it.media?.src ? <MediaBox edit={`items.${i}.media`} media={{ ...it.media, aspect: it.media.aspect ?? "3/1" }} rounded={false} className="object-contain" /> : <span className="type-h4">{it.title ?? it.media?.alt}</span>}
          </div>
        ))}
      </div>
    </SectionShell>
  );
}

export function Testimonials({ section }: SectionProps) {
  const items = section.content.items ?? [];
  return (
    <SectionShell section={section}>
      <Header section={section} />
      <Grid section={section}>
        {items.map((it, i) => (
          <Card key={i} data-edit={`items.${i}`}>
            <CardContent>
              <Quote className="size-6 text-primary" aria-hidden />
              <blockquote className="type-body-lg">{it.quote ?? it.description ?? it.title}</blockquote>
            </CardContent>
            <CardFooter className="gap-3">
              {it.media ? <MediaBox edit={`items.${i}.media`} media={{ ...it.media, aspect: "1/1" }} className="size-10 rounded-[var(--radius-pill)]" /> : <span className="size-10 rounded-[var(--radius-pill)] bg-muted" />}
              <div className="flex flex-col">
                <span className="type-small font-semibold">{it.author ?? it.title}</span>
                {it.eyebrow && <span className="type-caption text-muted-foreground">{it.eyebrow}</span>}
              </div>
              {it.value && <span className="ml-auto flex items-center gap-1 type-small"><Star className="size-4 fill-current text-primary" />{it.value}</span>}
            </CardFooter>
          </Card>
        ))}
      </Grid>
    </SectionShell>
  );
}

export function Gallery({ section }: SectionProps) {
  const items = section.content.items ?? [];
  return (
    <SectionShell section={section}>
      <Header section={section} />
      <Grid section={section}>
        {items.map((it, i) => (
          <figure key={i} data-edit={`items.${i}`} className="flex flex-col gap-2">
            <MediaBox edit={`items.${i}.media`} media={it.media ?? { alt: it.title ?? `Image ${i + 1}`, aspect: "4/3" }} />
            {it.title && <figcaption className="type-small text-muted-foreground">{it.title}</figcaption>}
          </figure>
        ))}
      </Grid>
    </SectionShell>
  );
}

/** Lists of entries (news, ranked lists, articles). Rows inside cards, cards on the IR grid. */
export function ContentList({ section }: SectionProps) {
  const items = section.content.items ?? [];
  const cols = section.layout.columns;
  const multi = Math.max(cols.compact, cols.regular, cols.wide) > 1;
  // With several columns, deal rows into one card per column (like a dashboard of lists).
  // Titled lists (item.group starts one) or rows dealt evenly into one card per column.
  const titled = items.some((it) => it.group);
  let chunks: Item[][];
  if (titled) {
    chunks = [];
    for (const it of items) (it.group || !chunks.length ? chunks.push([it]) : chunks[chunks.length - 1].push(it));
  } else {
    const groups = section.layout.measured?.lists ?? (multi ? Math.max(1, cols.wide) : 1);
    const perGroup = Math.ceil(items.length / groups);
    chunks = Array.from({ length: groups }, (_, g) => items.slice(g * perGroup, (g + 1) * perGroup));
  }
  return (
    <SectionShell section={section}>
      <Header section={section} />
      <Grid section={section}>
        {chunks.map((rows, g) => (
          <div key={g} className="flex flex-col gap-3">
          {rows[0]?.group && <h3 className="type-h4">{rows[0].group}</h3>}
          <Card className="gap-0 p-0">
            <ul className="divide-y divide-border">
              {rows.map((it, i) => (
                <li key={i} data-edit={`items.${items.indexOf(it)}`} className="flex items-start justify-between gap-4 px-5 py-4">
                  <div className="flex min-w-0 flex-col gap-1">
                    {it.eyebrow && <span className="type-caption text-muted-foreground">{it.eyebrow}</span>}
                    <ItemLink item={it} className="type-body font-semibold">{it.title}</ItemLink>
                    {it.description && <span className="truncate type-small text-muted-foreground">{it.description}</span>}
                  </div>
                  {it.value && <Badge>{it.value}</Badge>}
                </li>
              ))}
            </ul>
          </Card>
          </div>
        ))}
      </Grid>
      <Actions actions={section.content.actions} size="md" />
    </SectionShell>
  );
}

export function Team({ section }: SectionProps) {
  const items = section.content.items ?? [];
  return (
    <SectionShell section={section}>
      <Header section={section} />
      <Grid section={section}>
        {items.map((it, i) => (
          <div key={i} data-edit={`items.${i}`} className="flex flex-col items-center gap-3 text-center">
            <MediaBox edit={`items.${i}.media`} media={{ ...(it.media ?? { alt: it.title ?? "" }), aspect: "1/1" }} className="w-32 rounded-[var(--radius-pill)]" />
            <h3 className="type-h4">{it.title}</h3>
            {(it.eyebrow ?? it.description) && <p className="type-small text-muted-foreground">{it.eyebrow ?? it.description}</p>}
          </div>
        ))}
      </Grid>
    </SectionShell>
  );
}

/** Product cards. The Cart plugin overrides this role to add "add to cart". */
export function ProductGrid({ section }: SectionProps) {
  const items = section.content.items ?? [];
  return (
    <SectionShell section={section}>
      <Header section={section} />
      <Grid section={section}>
        {items.map((it, i) => (
          <Card key={i} data-edit={`items.${i}`} className="gap-3 p-4">
            <MediaBox edit={`items.${i}.media`} media={it.media ?? { alt: it.title ?? "", aspect: "1/1" }} />
            <div className="flex items-start justify-between gap-2">
              <CardTitle className="type-body font-semibold"><ItemLink item={it}>{it.title}</ItemLink></CardTitle>
              {it.price && <span className="type-body font-semibold">{it.price}</span>}
            </div>
            {it.description && <CardDescription>{it.description}</CardDescription>}
            {it.cta && <LinkButton link={{ variant: "outline", ...it.cta }} size="sm" className="w-full" />}
          </Card>
        ))}
      </Grid>
    </SectionShell>
  );
}
