import { Menu, Search } from "lucide-react";
import { Actions, Icon, MediaBox, SectionShell } from "@/components/blocks";
import { shadowCss } from "@/core/styles";
import type { Field, Link, Section, Site } from "@/core/site";
import { cn } from "@/lib/utils";
import type { SectionProps } from "./types";

export function Brand({ section, site }: { section: Section; site: Site }) {
  const b = section.content.brand;
  return (
    <a href="/" data-edit="brand" className="flex items-center gap-2 type-h4">
      {b?.logo?.src ? <MediaBox edit="brand" media={{ ...b.logo, aspect: "1/1" }} className="size-8" /> : <Icon name="box" className="size-6" />}
      <span>{b?.name ?? site.meta.name}</span>
    </a>
  );
}

/** Top bar: brand left, links centre/right, actions right; collapses to a <details> menu on compact. */
function NavLinks({ links, measured, underline, className }: { links: Link[]; measured: boolean; underline?: boolean; className?: string }) {
  return (
    <nav className={cn("hidden items-center gap-6 md:flex", className)} aria-label="Main">
      {links.map((l, i) => (
        <a
          key={i}
          href={l.href}
          data-edit={`links.${i}`}
          className={cn(
            "flex items-center gap-2 whitespace-nowrap type-small hover:opacity-100",
            measured ? "font-semibold" : "opacity-80",
            underline && "relative py-1 after:absolute after:inset-x-0 after:-bottom-0.5 after:h-0.5 after:origin-left after:scale-x-0 after:bg-primary after:transition-transform hover:after:scale-x-100",
            underline && i === 0 && "after:scale-x-100",
          )}
        >
          {l.label}
          <Icon name={l.icon} className="size-4" />
        </a>
      ))}
    </nav>
  );
}

function MenuButton({ links, actions, always }: { links?: Link[]; actions?: Link[]; always?: boolean }) {
  if (!links?.length && !actions?.length) return null;
  return (
    <details className={cn("relative", !always && "md:hidden")}>
      <summary className="list-none rounded-md p-2 hover:bg-foreground/5 [&::-webkit-details-marker]:hidden" aria-label="Menu">
        <Menu className="size-5" />
      </summary>
      <div className="absolute right-0 z-50 mt-2 flex min-w-48 flex-col gap-1 rounded-lg border bg-popover p-2 text-popover-foreground shadow-2">
        {[...(links ?? []), ...(actions ?? [])].map((l, i) => <a key={i} href={l.href} className="rounded-md px-3 py-2 type-small hover:bg-muted">{l.label}</a>)}
      </div>
    </details>
  );
}

/** Top bar: brand, links, actions. Variant from section.style.nav (default, centered, split, floating, minimal, underline). */
export function TopBar({ section, site, links, actions, search }: { section: Section; site: Site; links?: Link[]; actions?: Link[]; search?: Field }) {
  // Measured layouts put the links next to the brand and search + actions on the right.
  const measured = !!section.layout.measured;
  const variant = section.style?.nav?.variant ?? "default";
  const size = measured ? "md" : "sm";
  if (variant === "centered")
    return (
      <div className="flex w-full flex-col items-center gap-4 text-center">
        <Brand section={section} site={site} />
        <div className="flex w-full items-center justify-center gap-8">
          {!!links?.length && <NavLinks links={links} measured={measured} />}
          <Actions actions={actions} size="sm" className="hidden flex-nowrap md:flex" />
          <MenuButton links={links} actions={actions} />
        </div>
      </div>
    );
  if (variant === "split")
    return (
      <div className="grid w-full grid-cols-[1fr_auto_1fr] items-center gap-6 text-left">
        <div>{!!links?.length && <NavLinks links={links} measured={measured} />}<MenuButton links={links} actions={actions} /></div>
        <Brand section={section} site={site} />
        <Actions actions={actions} size={size} className="hidden flex-nowrap justify-end md:flex" />
      </div>
    );
  if (variant === "minimal")
    return (
      <div className="flex w-full items-center justify-between gap-6 text-left">
        <Brand section={section} site={site} />
        <div className="flex items-center gap-3">
          <Actions actions={actions?.slice(0, 1)} size={size} className="hidden flex-nowrap md:flex" />
          <MenuButton links={links} actions={actions} always />
        </div>
      </div>
    );
  const bar = (
    <div className={cn("flex w-full items-center justify-between gap-6 text-left", variant === "floating" && "rounded-[var(--radius-pill)] border bg-card/85 px-6 py-3 text-card-foreground shadow-2 backdrop-blur")}>
      <Brand section={section} site={site} />
      {!!links?.length && <NavLinks links={links} measured={measured} underline={variant === "underline"} className={cn(measured && "lg:mr-auto lg:ml-16 lg:gap-12")} />}
      <div className="flex items-center gap-2 lg:gap-6">
        {search && (
          <form role="search" action="/search" className="hidden h-14 w-60 items-center rounded-[var(--radius-pill)] border border-current/80 px-5 lg:flex">
            <label htmlFor="nav-q" className="sr-only">{search.label}</label>
            <input id="nav-q" name={search.name} type="search" placeholder={search.placeholder ?? search.label} className="min-w-0 flex-1 bg-transparent type-small outline-none" />
            <Search className="size-5" aria-hidden />
          </form>
        )}
        <Actions actions={actions} size={size} className="hidden flex-nowrap whitespace-nowrap md:flex" />
        <MenuButton links={links} actions={actions} />
      </div>
    </div>
  );
  return bar;
}

export default function Navigation({ section, site }: SectionProps) {
  const ns = section.style?.nav;
  const sticky = ns?.sticky ?? section.variant === "sticky";
  const overlay = section.layout.measured?.overlay;
  return (
    <SectionShell
      section={section}
      as="header"
      className={cn(
        sticky && !overlay && "sticky top-0 z-40 backdrop-blur",
        overlay && "lg:absolute lg:inset-x-0 lg:z-30 lg:bg-transparent",
        ns?.border && "border-b",
        ns?.shadow && ns.shadow !== "none" && "shadow-[var(--nav-sh)]",
      )}
      style={ns?.shadow ? { ["--nav-sh" as string]: shadowCss(ns.shadow) } : undefined}
    >
      <TopBar section={section} site={site} links={section.content.links} actions={section.content.actions} search={section.content.fields?.find((f) => f.type === "search")} />
    </SectionShell>
  );
}
