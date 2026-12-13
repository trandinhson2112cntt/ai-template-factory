// AI copywriting: replace the IR placeholders in site.json with real copy for the user's product.
// Claude returns only TEXT for existing slots (same sections, same number of actions/items),
// so the layout from the reference site can never be broken by this step.
import { z } from "zod";
import { generate } from "./llm.mjs";

const Str = z.string().nullable();
const ItemCopy = z.object({
  title: Str, description: Str, eyebrow: Str, value: Str, label: Str, quote: Str, author: Str,
  price: Str, period: Str, features: z.array(z.string()).nullable(), cta_label: Str,
  link_labels: z.array(z.string()).nullable().describe("Labels for the item's links (footer groups), same count"),
  image_query: Str.describe("Only when the item has_image: 2-4 ENGLISH stock-photo keywords for its photo"),
});
export const CopyPatch = z.object({
  site_name: z.string(),
  site_description: z.string().describe("One sentence for SEO"),
  image_topic: z.string().describe("2-4 ENGLISH stock-photo keywords for the whole site, e.g. 'yoga studio class'"),
  sections: z.array(z.object({
    id: z.string(),
    eyebrow: Str, title: Str, subtitle: Str, body: Str, legal: Str,
    action_labels: z.array(z.string()).describe("Same count as given"),
    link_labels: z.array(z.string()).describe("Same count as given"),
    field_labels: z.array(z.string()).describe("Same count as given"),
    items: z.array(ItemCopy).describe("Same count and order as given"),
    image_query: Str.describe("Only when the section has_image: 2-4 ENGLISH stock-photo keywords for its main/background photo"),
  })),
});

const SYSTEM = `You are a conversion copywriter. You fill an existing landing page layout with copy for the user's product.
Rules:
- Return one entry per given section id, same order.
- Only fill fields that exist in the given section (null otherwise). Keep the same number of actions, links, fields and items.
- Keep lengths close to the current placeholder lengths so the design still fits.
- Write in the requested language. Be concrete and specific to the product; no lorem ipsum, no invented statistics presented as facts (use plausible but clearly product-level numbers only where a stat slot exists, and keep them modest).
- No markdown.
- Image keywords (image_topic, image_query) are always in English, concrete and photographable ("barista pouring latte", not "quality"), for a free stock photo search.`;

/** The part of site.json Claude needs to see: ids, roles and current text. */
function outline(site) {
  return site.screens.flatMap((sc) => sc.sections.map((s) => {
    const c = s.content;
    return {
      id: s.id, role: s.role,
      eyebrow: c.eyebrow ?? null, title: c.title ?? null, subtitle: c.subtitle ?? null, body: c.body ?? null, legal: c.legal ?? null,
      actions: (c.actions ?? []).map((a) => a.label),
      links: (c.links ?? []).map((a) => a.label),
      fields: (c.fields ?? []).map((f) => f.label),
      ...(c.media || c.background ? { has_image: true } : {}),
      items: (c.items ?? []).map((it) => Object.fromEntries(Object.entries({
        title: it.title, description: it.description, eyebrow: it.eyebrow, value: it.value, label: it.label, quote: it.quote,
        author: it.author, price: it.price, period: it.period, features: it.features, cta_label: it.cta?.label,
        link_labels: it.links?.map((l) => l.label),
        has_image: it.media ? true : undefined,
      }).filter(([, v]) => v !== undefined))),
    };
  }));
}

/** Apply a CopyPatch onto a site without changing its structure. */
export function mergeCopy(site, patch) {
  const next = structuredClone(site);
  next.meta.name = patch.site_name || next.meta.name;
  next.meta.description = patch.site_description || next.meta.description;
  if (patch.image_topic) next.meta.image_topic = patch.image_topic;
  const byId = new Map(patch.sections.map((s) => [s.id, s]));
  const setIf = (obj, key, val) => { if (val != null && obj[key] !== undefined) obj[key] = val; };
  for (const sc of next.screens) {
    for (const s of sc.sections) {
      const p = byId.get(s.id);
      if (!p) continue;
      const c = s.content;
      for (const k of ["eyebrow", "title", "subtitle", "body", "legal"]) setIf(c, k, p[k]);
      if (c.brand) c.brand.name = next.meta.name;
      if (p.image_query) for (const m of [c.media, c.background]) if (m) m.query = p.image_query;
      (c.actions ?? []).forEach((a, i) => { if (p.action_labels[i]) a.label = p.action_labels[i]; });
      (c.links ?? []).forEach((a, i) => { if (p.link_labels[i]) a.label = p.link_labels[i]; });
      (c.fields ?? []).forEach((f, i) => { if (p.field_labels[i]) f.label = p.field_labels[i]; });
      (c.items ?? []).forEach((it, i) => {
        const q = p.items[i];
        if (!q) return;
        for (const k of ["title", "description", "eyebrow", "value", "label", "quote", "author", "price", "period"]) setIf(it, k, q[k]);
        if (q.features && it.features) it.features = q.features.slice(0, Math.max(it.features.length, q.features.length));
        if (q.cta_label && it.cta) it.cta.label = q.cta_label;
        (it.links ?? []).forEach((l, j) => { if (q.link_labels?.[j]) l.label = q.link_labels[j]; });
        if (it.media && q.title) it.media.alt = q.title;
        if (it.media && q.image_query) it.media.query = q.image_query;
      });
    }
  }
  return next;
}

export async function rewriteCopy({ apiKey, provider = "auto", site, brief, language, effort = "low" }) {
  const content = [{
    type: "text",
    text: `Product brief from the user:\n<brief>\n${brief}\n</brief>\n\nLanguage: ${language || site.meta.language}\n\nCurrent page (placeholders):\n<sections>\n${JSON.stringify(outline(site))}\n</sections>`,
  }];
  const r = await generate({ provider, apiKey, system: SYSTEM, content, schema: CopyPatch, effort, maxTokens: 16000 });
  return { site: mergeCopy(site, r.data), usage: r.usage, provider: r.provider };
}
