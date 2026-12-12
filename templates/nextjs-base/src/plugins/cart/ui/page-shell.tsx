// Wraps plugin pages (/cart, /checkout/success) in the site's own navigation and footer,
// so they look like the rest of the generated site.
import type { ReactNode } from "react";
import NextLink from "next/link";
import { notFound } from "next/navigation";
import { site } from "@/content/load";
import { resolveSection } from "@/sections/registry";

export function PluginPage({ plugin, title, children }: { plugin: string; title: string; children: ReactNode }) {
  if (!site.plugins.includes(plugin)) notFound();
  const home = site.screens.find((s) => s.path === "/") ?? site.screens[0];
  const nav = home?.sections.find((s) => s.role === "navigation");
  const footer = home?.sections.find((s) => s.role === "footer");
  const render = (s: typeof nav) => {
    if (!s) return null;
    const C = resolveSection(s, site.plugins);
    return <C section={s} site={site} />;
  };
  return (
    <>
      {nav ? (
        render(nav)
      ) : (
        <header className="mx-auto w-full max-w-6xl px-5 pt-6 md:px-8">
          <NextLink href="/" className="type-h4">{site.meta.name}</NextLink>
        </header>
      )}
      <main data-plugin-page={plugin} className="mx-auto flex w-full max-w-6xl flex-col gap-8 px-5 py-[var(--space-8,4rem)] md:px-8">
        <h1 className="type-h2">{title}</h1>
        {children}
      </main>
      {render(footer)}
    </>
  );
}
