import { Menu } from "lucide-react";
import { Actions, Icon, MediaBox, SectionShell } from "@/components/blocks";
import type { Link, Section, Site } from "@/core/site";
import type { SectionProps } from "./types";

export function Brand({ section, site }: { section: Section; site: Site }) {
  const b = section.content.brand;
  return (
    <a href="/" className="flex items-center gap-2 type-h4">
      {b?.logo?.src ? <MediaBox media={{ ...b.logo, aspect: "1/1" }} className="size-8" /> : <Icon name="box" className="size-6" />}
      <span>{b?.name ?? site.meta.name}</span>
    </a>
  );
}

/** Top bar: brand left, links centre/right, actions right; collapses to a <details> menu on compact. */
export function TopBar({ section, site, links, actions }: { section: Section; site: Site; links?: Link[]; actions?: Link[] }) {
  return (
    <div className="flex w-full items-center justify-between gap-6 text-left">
      <Brand section={section} site={site} />
      {!!links?.length && (
        <nav className="hidden items-center gap-6 md:flex" aria-label="Main">
          {links.map((l, i) => <a key={i} href={l.href} className="type-small opacity-80 hover:opacity-100">{l.label}</a>)}
        </nav>
      )}
      <div className="flex items-center gap-2">
        <Actions actions={actions} size="sm" className="hidden md:flex" />
        {(!!links?.length || !!actions?.length) && (
          <details className="relative md:hidden">
            <summary className="list-none rounded-md p-2 hover:bg-foreground/5 [&::-webkit-details-marker]:hidden" aria-label="Menu">
              <Menu className="size-5" />
            </summary>
            <div className="absolute right-0 z-50 mt-2 flex min-w-48 flex-col gap-1 rounded-lg border bg-popover p-2 text-popover-foreground shadow-2">
              {[...(links ?? []), ...(actions ?? [])].map((l, i) => <a key={i} href={l.href} className="rounded-md px-3 py-2 type-small hover:bg-muted">{l.label}</a>)}
            </div>
          </details>
        )}
      </div>
    </div>
  );
}

export default function Navigation({ section, site }: SectionProps) {
  const sticky = section.variant === "sticky";
  return (
    <SectionShell section={section} as="header" className={sticky ? "sticky top-0 z-40 backdrop-blur" : undefined}>
      <TopBar section={section} site={site} links={section.content.links} actions={section.content.actions} />
    </SectionShell>
  );
}
