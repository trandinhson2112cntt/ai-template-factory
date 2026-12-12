import { Menu, Search } from "lucide-react";
import { Actions, Icon, MediaBox, SectionShell } from "@/components/blocks";
import type { Field, Link, Section, Site } from "@/core/site";
import { cn } from "@/lib/utils";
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
export function TopBar({ section, site, links, actions, search }: { section: Section; site: Site; links?: Link[]; actions?: Link[]; search?: Field }) {
  // Measured layouts put the links next to the brand and search + actions on the right.
  const measured = !!section.layout.measured;
  return (
    <div className="flex w-full items-center justify-between gap-6 text-left">
      <Brand section={section} site={site} />
      {!!links?.length && (
        <nav className={cn("hidden items-center gap-6 md:flex", measured && "lg:mr-auto lg:ml-16 lg:gap-12")} aria-label="Main">
          {links.map((l, i) => (
            <a key={i} href={l.href} className={cn("flex items-center gap-2 whitespace-nowrap type-small hover:opacity-100", measured ? "font-semibold" : "opacity-80")}>
              {l.label}
              <Icon name={l.icon} className="size-4" />
            </a>
          ))}
        </nav>
      )}
      <div className="flex items-center gap-2 lg:gap-6">
        {search && (
          <form role="search" action="/search" className="hidden h-14 w-60 items-center rounded-[var(--radius-pill)] border border-current/80 px-5 lg:flex">
            <label htmlFor="nav-q" className="sr-only">{search.label}</label>
            <input id="nav-q" name={search.name} type="search" placeholder={search.placeholder ?? search.label} className="min-w-0 flex-1 bg-transparent type-small outline-none" />
            <Search className="size-5" aria-hidden />
          </form>
        )}
        <Actions actions={actions} size={measured ? "md" : "sm"} className="hidden flex-nowrap whitespace-nowrap md:flex" />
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
  const overlay = section.layout.measured?.overlay;
  return (
    <SectionShell
      section={section}
      as="header"
      className={cn(sticky && !overlay && "sticky top-0 z-40 backdrop-blur", overlay && "lg:absolute lg:inset-x-0 lg:z-30 lg:bg-transparent")}
    >
      <TopBar section={section} site={site} links={section.content.links} actions={section.content.actions} search={section.content.fields?.find((f) => f.type === "search")} />
    </SectionShell>
  );
}
