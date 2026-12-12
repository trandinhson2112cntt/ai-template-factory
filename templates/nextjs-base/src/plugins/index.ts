// Plugin registry. Add a plugin by importing it here; enable it for a site by
// listing its id in site.json "plugins". Nothing is registered in the base template.
//
//   import cart from "./cart";
//   const registry: TemplatePlugin[] = [cart];
import type { TemplatePlugin } from "./types";

const registry: TemplatePlugin[] = [];

export function enabledPlugins(ids: string[]): TemplatePlugin[] {
  const byId = new Map(registry.map((p) => [p.id, p]));
  const out: TemplatePlugin[] = [];
  const visit = (id: string, from?: string) => {
    const p = byId.get(id);
    if (!p) throw new Error(`Plugin "${id}"${from ? ` (required by ${from})` : ""} is enabled in site.json but not registered in src/plugins/index.ts`);
    if (out.includes(p)) return;
    (p.requires ?? []).forEach((r) => visit(r, id));
    out.push(p);
  };
  ids.forEach((id) => visit(id));
  return out;
}

export type { TemplatePlugin };
