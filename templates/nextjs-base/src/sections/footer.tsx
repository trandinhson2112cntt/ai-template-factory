import { Actions, Icon, SectionShell, gridCols, hasIcon } from "@/components/blocks";
import { Separator } from "@/components/ui/separator";
import { cn } from "@/lib/utils";
import type { SectionProps } from "./types";
import { Brand } from "./navigation";

export default function Footer({ section, site }: SectionProps) {
  const c = section.content;
  const groups = c.items ?? [];
  const brand = !(section.layout.measured?.no_brand && groups.length);
  return (
    <SectionShell section={section} as="footer" innerClassName="items-stretch text-left">
      <div className={cn("grid w-full gap-[var(--section-gap)]", groups.length && brand ? "lg:grid-cols-[1fr_3fr]" : "")}>
        {brand && <div className="flex flex-col gap-3">
          <Brand section={section} site={site} />
          {c.subtitle && <p className="max-w-xs type-small text-muted-foreground">{c.subtitle}</p>}
          <Actions actions={c.actions} size="sm" />
        </div>}
        {!!groups.length && (
          <div className={cn(gridCols({ ...section.layout.columns, compact: Math.max(2, section.layout.columns.compact) }), "gap-[var(--section-gap)]")}>
            {groups.map((g, i) => (
              <div key={i} className="flex flex-col gap-3">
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
      {(c.legal || c.links?.length) && (
        <>
          <Separator />
          <div className="flex flex-col-reverse gap-4 sm:flex-row sm:items-center sm:justify-between">
            <p className="type-caption text-muted-foreground">{c.legal ?? `© ${new Date().getFullYear()} ${site.meta.name}`}</p>
            <div className="flex gap-4">
              {(c.links ?? []).map((l, i) => (
                <a key={i} href={l.href} aria-label={l.label} className="type-small text-muted-foreground hover:text-current">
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
          </div>
        </>
      )}
    </SectionShell>
  );
}
