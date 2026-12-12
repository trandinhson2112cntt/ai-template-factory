import type { ComponentType, ReactNode } from "react";
import type { SectionComponent } from "@/sections/types";

/**
 * A feature pack (Cart, Auth, Admin, Blog...) that slots into the base template
 * without editing it. Enabled per site via site.json "plugins": ["cart", ...].
 *
 * Folder layout of a plugin, src/plugins/<id>/:
 *   index.ts        default export: TemplatePlugin
 *   sections/       components registered under `sections`
 *   routes/         Next.js route files; the generator copies them to
 *                   src/app/(plugins)/<id>/... (App Router routes are file-based)
 *   content.ts      optional zod schema for the plugin's own content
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
}
