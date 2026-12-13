// Deterministic baseline: UI IR -> Site content (src/content/site.json).
// No AI involved. Every IR section becomes exactly one Section (1:1, same order,
// same role, same layout), and its content_slots become placeholder content.
// The AI generator then rewrites copy, picks variants or adds custom sections on
// top of this baseline instead of starting from a blank page.
import type { IrAnimation, IrContentSlot, IrNode, IrSection, LayoutFacts, SectionRole, UiIr } from "./ir.ts";
import { applyLayoutFacts } from "./fidelity.ts";
import { type Item, type Link, type Motion, type Section, type SectionContent, type Site, SITE_VERSION } from "./site.ts";

const DEFAULT_ITEMS: Partial<Record<SectionRole, number>> = {
  logo_cloud: 6, features: 3, steps: 3, stats: 3, testimonials: 3, pricing: 3, faq: 4,
  gallery: 6, content_list: 4, team: 4, product_grid: 4, footer: 3,
};
const ITEM_PRIMITIVES = new Set(["card", "list", "avatar", "rating", "accordion", "carousel", "grid", "image", "custom"]);
// "item_2_title", "card_3_description", "step_1_name": one slot per item instance (new prompt).
const NUMBERED_ITEM = /^(item|stat|card|feature|plan|tier|post|quote|testimonial|member|person|product|step|faq|question|logo|entry|article|path|option|link_group|group|column)s?_(\d{1,2})_(.+)$/;
const ITEM_PREFIX = /^(item|stat|card|feature|plan|tier|post|quote|testimonial|member|person|product|step|faq|question|logo|entry|article|group|link_group|image|photo)s?_(.+)$/;

type ItemKey = keyof Item;
function itemField(suffix: string, kind: IrContentSlot["kind"]): ItemKey {
  if (/^(name|title|heading|question|headline)$/.test(suffix)) return "title";
  if (/^(description|text|body|summary|excerpt|answer|desc)$/.test(suffix)) return "description";
  if (/^(value|number|count|meta|metric|stat)$/.test(suffix) || kind === "number") return "value";
  if (/^(label|caption|unit)$/.test(suffix)) return "label";
  if (/^(price|cost)$/.test(suffix) || kind === "price") return "price";
  if (/^(period|interval)$/.test(suffix)) return "period";
  if (/^(quote|review)$/.test(suffix)) return "quote";
  if (/^(author|by|person)$/.test(suffix)) return "author";
  if (/^(role|position|company|tagline|kicker|eyebrow|overline)$/.test(suffix)) return "eyebrow";
  if (/^(image|photo|avatar|thumbnail|logo|media)$/.test(suffix) || kind === "image" || kind === "logo") return "media";
  if (/^(icon)$/.test(suffix) || kind === "icon") return "icon";
  if (/^(link|cta|action|href|url)$/.test(suffix) || kind === "link") return "cta";
  if (/^(features|bullets|perks)$/.test(suffix) || kind === "list") return "features";
  if (kind === "date") return "eyebrow";
  return "description";
}

function itemCount(s: IrSection): number {
  const fromNodes = s.nodes
    .filter((n: IrNode) => ITEM_PRIMITIVES.has(n.primitive) || n.count > 1)
    .filter((n) => !/^(primary_action|secondary_action|section_title|page_title)$/.test(n.role))
    .map((n) => n.count);
  const max = fromNodes.length ? Math.max(...fromNodes) : 0;
  return Math.min(12, max > 1 ? max : DEFAULT_ITEMS[s.role] ?? (max || 3));
}

function numbered(text: string, i: number, n: number): string {
  return n > 1 && !/\d/.test(text) ? `${text} ${i + 1}` : text;
}

const NAV_LIKE = new Set<SectionRole>(["navigation", "footer"]);

const ENTRANCE_OF: Partial<Record<IrAnimation["effect"], Motion["entrance"]>> = {
  fade: "fade", fade_up: "fade_up", fade_down: "fade_down", fade_left: "fade_left", fade_right: "fade_right",
  scale: "scale", blur: "blur", clip: "fade", slide: "fade_up",
};

/** IR animations -> one Motion per section (the platform-neutral subset the templates render). */
export function motionFromIr(animations: IrAnimation[] | undefined): Motion | undefined {
  if (!animations?.length) return undefined;
  const entranceAnim = animations.find((a) => (a.trigger === "scroll_into_view" || a.trigger === "load") && ENTRANCE_OF[a.effect]);
  const hoverAnim = animations.find((a) => a.trigger === "hover");
  const loopAnim = animations.find((a) => a.trigger === "loop" || ["marquee", "float", "pulse"].includes(a.effect));
  const hover: Motion["hover"] = !hoverAnim ? "none" : hoverAnim.effect === "glow" ? "glow" : hoverAnim.effect === "scale" ? "scale" : "lift";
  const loop: Motion["loop"] = !loopAnim ? "none" : (["marquee", "float", "pulse"] as const).find((e) => e === loopAnim.effect) ?? "float";
  const motion: Motion = {
    entrance: entranceAnim ? ENTRANCE_OF[entranceAnim.effect]! : "none",
    duration_ms: Math.min(3000, Math.max(0, entranceAnim?.duration_ms ?? 600)),
    stagger_ms: Math.min(1000, Math.max(0, entranceAnim?.stagger_ms ?? 0)),
    hover,
    loop,
  };
  return motion.entrance === "none" && hover === "none" && loop === "none" ? undefined : motion;
}

export function sectionFromIr(screenId: string, s: IrSection): Section {
  const c: SectionContent = {};
  const itemSlots: { key: ItemKey; slot: IrContentSlot }[] = [];
  const links: Link[] = [];
  const linkSlotNames: string[] = []; // parallel to links
  const actions: Link[] = [];
  const groupTitles: string[] = [];
  const numbered_: { key: ItemKey; slot: IrContentSlot }[][] = []; // item_1_title, item_2_title...
  const footerCols: Item[] = []; // col_1_title, col_1_link_1...
  const social: Link[] = [];
  const lists: { title?: string; rows: Item[] }[] = [];

  for (const slot of s.content_slots) {
    // "hero_title", "section_title", "footer_legal" -> "title", "title", "legal".
    const name = slot.name.toLowerCase().replace(/^(hero|section|page|main|header|footer|nav|card|panel|block)_(?=[a-z])/, "");
    const ph = slot.placeholder;
    const m = ITEM_PREFIX.exec(name);
    const numberedItem = NUMBERED_ITEM.exec(name);
    if (name === "group_title" || name === "column_title") { groupTitles.push(ph); continue; }
    // A headline split into one slot per line: one title with line breaks.
    if (/^(hero_|title_|headline_|heading_|slogan_)?line_?\d+$/.test(name)) { c.title = c.title ? `${c.title}\n${ph}` : ph; continue; }
    // Footer columns: col_2_title, col_2_link_3.
    const col = /^col(?:umn)?_(\d+)_(title|heading|link_?\d*)$/.exec(name);
    if (col) {
      const g = (footerCols[Number(col[1]) - 1] ??= { links: [] });
      if (/^(title|heading)$/.test(col[2])) g.title = ph;
      else g.links!.push({ label: ph, href: "#" });
      continue;
    }
    if (/^social(_link)?_?\d*$/.test(name) || (slot.kind === "icon" && /social|facebook|instagram|linkedin|youtube|twitter|tiktok/.test(name + ph))) {
      social.push({ label: ph, href: "#", icon: ph.toLowerCase().replace(/[^a-z]+/g, "-").replace(/^-|-$/g, "") });
      continue;
    }
    if (/code/.test(name) && !/(language|lang|copy|label|caption|title)/.test(name) && (slot.kind === "text" || slot.kind === "rich_text")) {
      c.code = { ...c.code, text: ph };
      continue;
    }
    if (/code_?(language|lang)/.test(name)) { c.code = { text: "", ...c.code, language: ph }; continue; }
    if (/^tabs?_?\d+$/.test(name)) { (c.code ??= { text: "" }).tabs = [...(c.code.tabs ?? []), ph]; continue; }
    // Several ranked lists: list_2_title + list_2_items ("10 items: name / description / meta").
    const list = /^list_?(\d+)_(title|heading|name|items|rows|entries)$/.exec(name);
    if (list) {
      const L = (lists[Number(list[1]) - 1] ??= { rows: [] });
      if (/^(title|heading|name)$/.test(list[2])) L.title = ph;
      else {
        const m2 = /^(\d+)\s*items?\s*:\s*(.*)$/i.exec(ph);
        const n = Math.min(12, Number(m2?.[1] ?? 5));
        const [t, d, v] = (m2?.[2] ?? ph).split(/\s+\/\s+/);
        L.rows = Array.from({ length: n }, (_, k) => ({ title: k ? `${t}-${k + 1}` : t, ...(d ? { description: d } : {}), ...(v ? { value: v } : {}) }));
      }
      continue;
    }
    if (numberedItem) {
      const i = Number(numberedItem[2]) - 1;
      (numbered_[i] ??= []).push({ key: itemField(numberedItem[3], slot.kind), slot });
      continue;
    }
    if (m) { itemSlots.push({ key: itemField(m[2], slot.kind), slot }); continue; }
    switch (slot.kind) {
      case "logo":
        // Only the section's own brand; partner / sponsor / client logos are not the brand.
        if (!/(partner|sponsor|client|customer|press|investor|backer)/.test(name) && !c.brand) c.brand = { name: ph, logo: { alt: ph } };
        break;
      case "image":
      case "video":
        c.media ??= { alt: ph, aspect: "16/10" };
        break;
      case "form":
        c.fields ??= [{ name: "email", label: ph || "Email", type: "email", placeholder: ph }];
        break;
      case "number":
      case "price":
        itemSlots.push({ key: itemField(name, slot.kind), slot });
        break;
      case "list":
        itemSlots.push({ key: "title", slot });
        break;
      case "link": {
        const isAction = /^(cta|action|primary|secondary|sign_?in|sign_?up|login|register|get_started|button)/.test(name) || /action/.test(name);
        const l: Link = { label: ph, href: "#" };
        if ((NAV_LIKE.has(s.role) && !isAction) || /^(link|social|nav)/.test(name)) {
          links.push(l);
          linkSlotNames.push(name);
        } else actions.push(l);
        break;
      }
      default: {
        if (/search/.test(name)) { c.fields = [...(c.fields ?? []), { name: "q", label: ph, type: "search", placeholder: ph }]; break; }
        if (/^(eyebrow|kicker|badge|tag|overline)(_|$)/.test(name)) c.eyebrow ??= ph;
        else if (/^(title|heading|headline|page_title|section_title)$/.test(name) && !c.title) c.title = ph;
        else if (/^(subtitle|subheading|tagline|lead|description|intro|summary)/.test(name) && !c.subtitle) c.subtitle = ph;
        else if (/^(legal|copyright)/.test(name)) c.legal = ph;
        else if (/^(paragraph|body|copy|text|content)(_|$)/.test(name) && c.title) c.body = c.body ? `${c.body}\n\n${ph}` : ph;
        else if (!c.title) c.title = ph;
        else if (!c.subtitle) c.subtitle = ph;
        else c.body = c.body ? `${c.body}\n\n${ph}` : ph;
      }
    }
  }

  // Nodes can imply content the slots did not list.
  if (!c.fields && s.nodes.some((n) => n.primitive === "input" && /search/.test(n.role)))
    c.fields = [{ name: "q", label: "Search", type: "search", placeholder: "Search" }];
  if (!c.fields && s.role === "auth")
    c.fields = [{ name: "email", label: "Email", type: "email", required: true }, { name: "password", label: "Password", type: "password", required: true }];
  if (!c.fields && ["newsletter", "contact", "form", "settings"].includes(s.role))
    c.fields = s.role === "contact"
      ? [{ name: "name", label: "Name", type: "text" }, { name: "email", label: "Email", type: "email" }, { name: "message", label: "Message", type: "textarea" }]
      : [{ name: "email", label: "Email", type: "email", placeholder: "you@example.com" }];
  actions.forEach((a, i) => (a.variant = i === 0 ? "primary" : "outline"));
  if (actions.length) c.actions = actions;

  // Items
  const roleNeedsItems = DEFAULT_ITEMS[s.role] !== undefined;
  if (lists.length) {
    c.items = lists.filter(Boolean).flatMap((L) => L.rows.map((r, k) => (k === 0 && L.title ? { ...r, group: L.title } : r)));
  } else if (footerCols.length) {
    c.items = footerCols.filter(Boolean);
    const rest = [...social, ...links];
    if (rest.length) c.links = rest;
  } else if (s.role === "footer" && (groupTitles.length || links.length)) {
    // Footer: column groups of links, plus a bottom row of social links.
    const social = links.filter((l, i) => /social/.test(linkSlotNames[i]));
    const groupLinks = links.filter((l, i) => !/social/.test(linkSlotNames[i]));
    const headingNode = s.nodes.find((n) => n.primitive === "heading");
    const linkNode = s.nodes.find((n) => n.primitive === "link");
    const iconNode = s.nodes.find((n) => n.primitive === "icon");
    const n = Math.min(6, headingNode?.count || groupTitles.length || 3);
    const per = Math.min(6, Math.max(2, Math.ceil((linkNode?.count ?? n * 4) / n)));
    const base = groupLinks[0] ?? { label: "Link", href: "#" };
    c.items = Array.from({ length: n }, (_, i) => ({
      title: numbered(groupTitles[i] ?? groupTitles[0] ?? "Links", i, n),
      links: Array.from({ length: per }, (_, j) => ({ ...base, label: numbered(base.label, j, per) })),
    }));
    if (social.length) {
      const k = Math.min(6, iconNode?.count ?? social.length);
      c.links = Array.from({ length: k }, (_, j) => ({ ...social[0], label: numbered(social[0].label, j, k) }));
    }
  } else if (numbered_.length) {
    c.items = numbered_.filter(Boolean).map((slots) => {
      const it: Item = {};
      for (const { key, slot } of slots) {
        const ph = slot.placeholder;
        if (key === "media") it.media = { alt: ph, aspect: s.role === "logo_cloud" ? "3/1" : "4/3" };
        else if (key === "cta") it.cta = { label: ph, href: "#" };
        else if (key === "features") it.features = ph.split(/\s*[;|]\s*/);
        else if (!it[key]) (it as Record<string, string>)[key] = ph;
      }
      return it;
    });
    if (links.length) c.links = links;
  } else {
    if (links.length) c.links = NAV_LIKE.has(s.role) && links.length === 1
      ? Array.from({ length: 4 }, (_, j) => ({ ...links[0], label: numbered(links[0].label, j, 4) }))
      : links;
    if (itemSlots.length || roleNeedsItems) {
      const n = itemCount(s);
      c.items = Array.from({ length: n }, (_, i) => {
        const it: Item = {};
        for (const { key, slot } of itemSlots) {
          const ph = slot.placeholder;
          if (key === "media") it.media = { alt: ph, aspect: s.role === "logo_cloud" ? "3/1" : "4/3" };
          else if (key === "cta") it.cta = { label: ph, href: "#" };
          else if (key === "features") it.features = ["One", "Two", "Three"].map((x) => `${ph} ${x.toLowerCase()}`);
          else if (key === "title") it.title = numbered(ph, i, n);
          else if (!it[key]) (it as Record<string, string>)[key] = ph;
        }
        if (!Object.keys(it).length) it.title = `Item ${i + 1}`;
        if (s.role === "pricing" && i === Math.floor(n / 2)) it.highlighted = true;
        return it;
      });
    }
  }
  if (social.length && !footerCols.length) c.links = [...(c.links ?? []), ...social];
  const { description: _description, ...layout } = s.layout;
  return {
    id: `${screenId}-${s.index}-${s.role.replace(/_/g, "-")}`,
    role: s.role,
    layout: {
      ...layout,
      columns: {
        compact: Math.max(1, s.layout.columns.compact),
        regular: Math.max(1, s.layout.columns.regular),
        wide: Math.max(1, s.layout.columns.wide),
      },
    },
    content: c,
    ...(motionFromIr(s.animations) ? { motion: motionFromIr(s.animations) } : {}),
    source: { screen: screenId, index: s.index, confidence: s.confidence },
  };
}

/** How well a section role fits measured facts (to catch an AI that shifted indexes). */
function roleFit(role: SectionRole, f: LayoutFacts | undefined, last: boolean): number {
  if (!f) return -1;
  const c = f.counts;
  switch (role) {
    case "navigation": return c.links >= 3 || c.dropdowns > 0 ? 2 : f.h < 160 ? 1 : -1;
    case "hero": return f.cover || (f.largest_text?.size ?? 0) >= 48 ? 2 : 0;
    case "footer": return last || c.links >= 6 ? 2 : 0;
    case "call_to_action": return f.h <= 100 ? 1 : 0;
    default: return f.h < 120 ? -1 : 0.5;
  }
}

/** Apply layout facts (first screen only), matched by index, shifted by -1/+1 when that fits the roles much better. */
function withFacts(ir: UiIr, screenIndex: number, sections: IrSection[], screenId: string, sourceImages = true): Section[] {
  const facts = screenIndex === 0 ? ir.source?.layout?.sections ?? [] : [];
  const byIndex = new Map(facts.map((f) => [f.index, f]));
  const lastIndex = Math.max(...facts.map((f) => f.index), -1);
  let offset = 0;
  if (facts.length) {
    const fit = (o: number) => sections.reduce((sum, s) => sum + roleFit(s.role, byIndex.get(s.index + o), s.index + o === lastIndex), 0);
    for (const o of [-1, 1]) if (fit(o) > fit(offset) + 1.5) offset = o;
  }
  const out = sections.map((s, j) => {
    const base = sectionFromIr(screenId, s);
    const f = byIndex.get(s.index + offset);
    return f ? applyLayoutFacts(base, f, ir.design_tokens, { first: j === 0, sourceImages }) : base;
  });
  // A transparent header drawn over the next section's photo/video: overlay it.
  out.forEach((s, j) => {
    const f = byIndex.get(sections[j].index + offset);
    const next = byIndex.get(sections[j].index + offset + 1);
    if (s.role === "navigation" && f && !f.background && next?.cover && next.cover.y < 0 && out[j + 1]) {
      // Over footage: same text colour as the cover's text (white on dark video).
      const coverText = out[j + 1].layout.measured?.text;
      s.layout.measured = { ...s.layout.measured, overlay: true, ...(coverText ? { text: coverText } : {}) };
      s.layout.background = { ...s.layout.background, kind: "none", token: "" };
      const m = out[j + 1].layout.measured ?? {};
      const lift = Math.round(-next.cover.y);
      out[j + 1].layout.measured = { ...m, height: (m.height ?? next.h) + lift, pad_top: (m.pad_top ?? 0) + lift, title_top: m.title_top !== undefined ? m.title_top + lift : undefined };
    }
  });
  return out;
}

/** opts.sourceImages (default true): fill media slots with the source page's photos (demo use). */
export function siteFromIr(ir: UiIr, name?: string, opts: { sourceImages?: boolean } = {}): Site {
  return {
    version: SITE_VERSION,
    meta: {
      name: name ?? "My Site",
      language: ir.app.language || "en",
      description: ir.app.summary,
      ...(ir.source?.url ? { source_url: ir.source.url } : {}),
    },
    screens: ir.screens.map((sc, i) => ({
      id: sc.id,
      path: i === 0 ? "/" : `/${sc.id.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}`,
      title: sc.name,
      description: i === 0 ? ir.app.summary : undefined,
      sections: withFacts(ir, i, [...sc.sections].sort((a, b) => a.index - b.index), sc.id, opts.sourceImages !== false),
    })),
    plugins: [],
  };
}
