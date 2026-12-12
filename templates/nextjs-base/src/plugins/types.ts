import type { ComponentType, ReactNode } from "react";
import type { SectionComponent } from "@/sections/types";

/**
 * A feature pack (Cart, Auth, Admin, Blog...) that slots into the base template
 * without editing it. Enabled per site via site.json "plugins": ["cart", ...].
 *
 * Folder layout of a plugin, src/plugins/<id>/:
 *   plugin.json     id, name, description, routes, backend, env (read by the Studio app)
 *   index.ts        default export: TemplatePlugin (plugin.json + components)
 *   sections/       components registered under `sections`
 *   core/           platform-neutral logic (no React DOM / Next.js), shared with mobile later
 *   ui/             web components, providers and page bodies
 *   content.ts      optional zod schema for the plugin's own content
 * Pages live in src/app/(plugins)/<route>/page.tsx (App Router is file-based) and
 * call PluginPage, which returns 404 when the plugin is not enabled in site.json.
 */
export interface TemplatePlugin {
  id: string;
  name: string;
  description: string;
  /** Other plugin ids this one needs (e.g. admin -> auth). */
  requires?: string[];
  /**
   * Section components, keyed "<role>" (replace the base role, e.g. product_grid
   * with add-to-cart buttons) or "<role>.<variant>" (new variant).
   */
  sections?: Record<string, SectionComponent>;
  /** Wraps every page: cart state, auth session, analytics... Must be a client or server component. */
  Provider?: ComponentType<{ children: ReactNode }>;
  /** Route paths the plugin adds, for the sitemap and the generator's checks. */
  routes?: string[];
  /**
   * Backend this plugin talks to: a folder in the repo's backends/ (e.g. "keystone-commerce").
   * The Studio export ships it next to the site. Plugins that share a backend share one database.
   */
  backend?: string;
  /** Env vars the site needs at build time, e.g. NEXT_PUBLIC_STORE_API_URL. */
  env?: string[];
}
