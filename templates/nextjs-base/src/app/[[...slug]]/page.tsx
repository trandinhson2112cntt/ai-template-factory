import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { screenByPath, site } from "@/content/load";
import { resolveSection } from "@/sections/registry";

type Params = { slug?: string[] };

export const dynamicParams = false;

export function generateStaticParams(): Params[] {
  return site.screens.map((s) => ({ slug: s.path === "/" ? [] : s.path.slice(1).split("/") }));
}

const pathOf = (slug?: string[]) => "/" + (slug ?? []).join("/");

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const screen = screenByPath(pathOf((await params).slug));
  if (!screen) return {};
  return { title: screen.path === "/" ? { absolute: site.meta.name } : screen.title, description: screen.description };
}

/** Renders one IR screen: its sections in order, each through the registry. */
export default async function ScreenPage({ params }: { params: Promise<Params> }) {
  const screen = screenByPath(pathOf((await params).slug));
  if (!screen) notFound();
  return (
    <main data-screen={screen.id}>
      {screen.sections.map((section) => {
        const Component = resolveSection(section, site.plugins);
        return <Component key={section.id} section={section} site={site} />;
      })}
    </main>
  );
}
