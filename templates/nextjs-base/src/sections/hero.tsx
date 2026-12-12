import { Search } from "lucide-react";
import { Actions, FieldInput, MediaBox, SectionHeading, SectionShell } from "@/components/blocks";
import { Button } from "@/components/ui/button";
import type { SectionProps } from "./types";
import { TopBar } from "./navigation";

/**
 * Hero. Handles the common shapes the IR describes:
 *  - brand present: the nav bar shares the hero band (top bar rendered inside)
 *  - search field present: prominent search form as the main action
 *  - media + split/start alignment: two columns, text left, media right
 */
export default function Hero({ section, site }: SectionProps) {
  const c = section.content;
  const split = !!c.media && section.layout.alignment !== "center";
  const search = c.fields?.find((f) => f.type === "search");
  const center = section.layout.alignment === "center";
  return (
    <SectionShell section={section}>
      {c.brand && <TopBar section={section} site={site} actions={search ? c.actions : undefined} links={c.links} />}
      <div className={split ? "grid w-full items-center gap-[var(--section-gap)] text-left lg:grid-cols-2" : "flex w-full flex-col items-center gap-[var(--section-gap)]"}>
        <div className={`flex flex-col gap-6 ${center && !split ? "items-center" : ""}`}>
          <SectionHeading eyebrow={c.eyebrow} title={c.title} subtitle={c.subtitle} level={1} align={center && !split ? "center" : "start"} />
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
      </div>
    </SectionShell>
  );
}
