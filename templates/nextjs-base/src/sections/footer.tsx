import { Actions, Icon, SectionShell, gridCols, hasIcon } from "@/components/blocks";
import { Separator } from "@/components/ui/separator";
import type { Link, Section, Site } from "@/core/site";
import { cn } from "@/lib/utils";
import type { SectionProps } from "./types";
import { Brand } from "./navigation";

function Social({ links }: { links: Link[] }) {
  return (
    <div className="flex flex-wrap gap-4">
      {links.map((l, i) => (
        <a key={i} href={l.href} data-edit={`links.${i}`} aria-label={l.label} className="type-small text-muted-foreground hover:text-current">
          {hasIcon(l.icon) ? (
            <Icon name={l.icon} className="size-5" />
          ) : l.icon ? (
            <span className="flex size-8 items-center justify-center rounded-full border border-current/40 type-caption uppercase">{l.label.slice(0, 1)}</span>
          ) : (
            l.label
          )}
        </a>
      ))}
    </div>
  );
}

const legalText = (section: Section, site: Site) => section.content.legal ?? `© ${new Date().getFullYear()} ${site.meta.name}`;

/** Footer. Variant from section.style.footer: default (brand + link columns), centered, minimal (one line), big_brand. */
export default function Footer({ section, site }: SectionProps) {
  const c = section.content;
  const groups = c.items ?? [];
  const fs = section.style?.footer;
  const variant = fs?.variant ?? "default";
  const inverted = fs?.inverted
    ? {
        className: "[--muted-foreground:color-mix(in_oklab,currentColor_72%,transparent)] [--border:color-mix(in_oklab,currentColor_18%,transparent)]",
        style: { backgroundColor: "var(--foreground)", color: "var(--background)" },
      }
    : { className: undefined, style: undefined };
  const legal = <p data-edit="legal" className="type-caption text-muted-foreground">{legalText(section, site)}</p>;

  if (variant === "centered" || variant === "minimal") {
    // Group links flattened into one row.
    const flat = groups.flatMap((g, i) => (g.links ?? []).map((l, j) => ({ l, edit: `items.${i}`, key: `${i}-${j}` })));
    if (variant === "minimal")
      return (
        <SectionShell section={section} as="footer" className={inverted.className} style={inverted.style} innerClassName="items-stretch text-left">
          <div className="flex w-full flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <Brand section={section} site={site} />
            <ul className="flex flex-wrap gap-x-6 gap-y-2">
              {flat.slice(0, 8).map(({ l, edit, key }) => <li key={key} data-edit={edit}><a href={l.href} className="type-small text-muted-foreground hover:text-current">{l.label}</a></li>)}
            </ul>
            {legal}
          </div>
        </SectionShell>
      );
    return (
      <SectionShell section={section} as="footer" className={inverted.className} style={inverted.style} innerClassName="items-center text-center">
        <Brand section={section} site={site} />
        {c.subtitle && <p data-edit="subtitle" className="max-w-md type-small text-muted-foreground">{c.subtitle}</p>}
        {!!flat.length && (
          <ul className="flex flex-wrap justify-center gap-x-8 gap-y-3">
            {flat.map(({ l, edit, key }) => <li key={key} data-edit={edit}><a href={l.href} className="type-small hover:text-primary">{l.label}</a></li>)}
          </ul>
        )}
        <Actions actions={c.actions} size="sm" className="justify-center" />
        {!!c.links?.length && <Social links={c.links} />}
        <Separator />
        {legal}
      </SectionShell>
    );
  }

  const brand = !(section.layout.measured?.no_brand && groups.length);
  return (
    <SectionShell section={section} as="footer" className={inverted.className} style={inverted.style} innerClassName="items-stretch text-left">
      <div className={cn("grid w-full gap-[var(--section-gap)]", groups.length && brand ? "lg:grid-cols-[1fr_3fr]" : "")}>
        {brand && <div className="flex flex-col gap-3">
          <Brand section={section} site={site} />
          {c.subtitle && <p data-edit="subtitle" className="max-w-xs type-small text-muted-foreground">{c.subtitle}</p>}
          <Actions actions={c.actions} size="sm" />
        </div>}
        {!!groups.length && (
          <div className={cn(gridCols({ ...section.layout.columns, compact: Math.max(2, section.layout.columns.compact) }), "gap-[var(--section-gap)]")}>
            {groups.map((g, i) => (
              <div key={i} data-edit={`items.${i}`} className="flex flex-col gap-3">
                {g.title && <h3 className="type-small font-semibold">{g.title}</h3>}
                <ul className="flex flex-col gap-2">
                  {(g.links ?? []).map((l, j) => (
                    <li key={j}><a href={l.href} className="type-small text-muted-foreground hover:text-current">{l.label}</a></li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
      </div>
      {(c.legal || c.links?.length || variant === "big_brand") && (
        <>
          <Separator />
          <div className="flex flex-col-reverse gap-4 sm:flex-row sm:items-center sm:justify-between">
            {legal}
            <Social links={c.links ?? []} />
          </div>
        </>
      )}
      {variant === "big_brand" && (
        <p data-edit="brand" aria-hidden className="select-none whitespace-nowrap text-center font-[family-name:var(--font-heading)] text-[clamp(3rem,14vw,12rem)] leading-none font-bold tracking-tight opacity-90">
          {c.brand?.name ?? site.meta.name}
        </p>
      )}
    </SectionShell>
  );
}
