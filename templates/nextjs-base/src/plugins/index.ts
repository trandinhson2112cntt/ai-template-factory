// Plugin registry. Registered plugins do nothing until a site lists their id in
// site.json "plugins" (the Studio editor's Plugin tab does that).
import type { TemplatePlugin } from "./types";
import admin from "./admin";
import cart from "./cart";

export const registry: TemplatePlugin[] = [cart, admin];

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
