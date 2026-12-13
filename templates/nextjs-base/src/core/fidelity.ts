// Layout fidelity: adjust a Section built from the IR with the layout facts the crawler measured
// on the source page (core/src/layout.rs). Facts are geometry, counts and colours only, so this
// makes the page LOOK like the source (heights, bands, cover media, card rows, button styles)
// while every word and image stays new. Platform-neutral (no React/Next).
import type { IrDesignTokens, LayoutFacts } from "./ir.ts";
import type { Item, Link, Section } from "./site.ts";
import { hexToRgb } from "./tokens.ts";

const HEX = /^#[0-9a-f]{6}$/i;

function dist(a: string, b: string): number {
  const x = hexToRgb(a), y = hexToRgb(b);
  if (!x || !y) return Infinity;
  const rm = (x[0] + y[0]) / 2;
  const [dr, dg, db] = [x[0] - y[0], x[1] - y[1], x[2] - y[2]];
  return Math.sqrt(((512 + rm) * dr * dr) / 256 + 4 * dg * dg + ((767 - rm) * db * db) / 256);
}

/** "rgb(255, 255, 255)" / "rgba(...)" (opaque enough) -> "#ffffff". */
export function cssColorToHex(css: string | null | undefined): string | undefined {
  const m = css && /rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)(?:[,\s/]+([\d.]+))?/.exec(css);
  if (!m || (m[4] !== undefined && Number(m[4]) < 0.6)) return undefined;
  return "#" + [m[1], m[2], m[3]].map((x) => Number(x).toString(16).padStart(2, "0")).join("");
}

/** Nearest design-token colour role to a measured colour, if it is close enough to be "the same". */
export function nearestColorToken(hex: string, tokens: IrDesignTokens, max = 36): string | null {
  const c = tokens.color;
  const roles: [string, string][] = [
    ["background", c.background], ["surface", c.surface], ["primary", c.primary], ["accent", c.accent],
    ["text", c.text], ["border", c.border], ...c.extra.map((e) => [e.name, e.hex] as [string, string]),
  ];
  let best: [string, number] | null = null;
  for (const [role, v] of roles) {
    const d = dist(hex, v);
    if (d <= max && (!best || d < best[1])) best = [role, d];
  }
  return best ? `color.${best[0]}` : null;
}

function median(xs: number[]): number {
  if (!xs.length) return 0;
  const a = [...xs].sort((p, q) => p - q);
  return a[Math.floor(a.length / 2)];
}

/** Resize an item list to n, reusing the last items' shape (new copy stays the AI's). */
function fitItems(items: Item[] | undefined, n: number): Item[] | undefined {
  if (!items?.length || n < 2 || items.length === n) return items;
  if (items.length > n) return items.slice(0, n);
  return Array.from({ length: n }, (_, i) => items[i] ?? { ...items[i % items.length] });
}

/** Button looks in reading order (left to right, top to bottom). */
function buttonStyles(f: LayoutFacts): Link["variant"][] {
  return f.buttons
    .filter((b) => !b.card && !b.icon_only && !b.dropdown && !b.has_media)
    .sort((a, b) => (Math.abs(a.y - b.y) > 20 ? a.y - b.y : a.x - b.x))
    .map((b) => (b.filled ? "primary" : b.bordered ? "outline" : "ghost"));
}

/** Text colour inside a panel: the colour with most characters among texts in its box. */
function textOnPanel(f: LayoutFacts, p: { x: number; y: number; w: number; h: number }): string | undefined {
  const votes = new Map<string, number>();
  for (const t of f.texts) {
    if (t.x < p.x || t.x > p.x + p.w || t.y < p.y || t.y > p.y + p.h || t.link) continue;
    const hex = cssColorToHex(t.color);
    if (hex) votes.set(hex, (votes.get(hex) ?? 0) + t.chars);
  }
  return [...votes.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
}

/** Among the biggest texts (>= 80% of the largest size), the colour with the most characters. */
export function mainTextColor(f: LayoutFacts): string | undefined {
  const max = Math.max(0, ...f.texts.map((t) => t.size));
  const votes = new Map<string, number>();
  for (const t of f.texts) {
    if (t.size < max * 0.8) continue;
    const hex = cssColorToHex(t.color);
    if (hex) votes.set(hex, (votes.get(hex) ?? 0) + Math.max(1, t.chars) * t.size);
  }
  return [...votes.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
}

type MediaFact = LayoutFacts["media"][number];
const VIDEO_FILE = /\.(mp4|webm|mov)(\?|#|$)/i;

/** A usable photo URL for a measured media box: the image itself, or a video's poster frame. */
function photoOf(m: Pick<MediaFact, "kind" | "src" | "poster">): { src: string; kind?: "video" } | null {
  if (m.kind === "video") {
    if (m.src && VIDEO_FILE.test(m.src)) return { src: m.src, kind: "video" };
    return m.poster ? { src: m.poster } : null;
  }
  return m.kind === "image" && m.src ? { src: m.src } : null;
}

/**
 * Put the source page's own photos into the media slots (demo use: the user replaces them later).
 * Cover photo/video -> content.background, the section's main photo -> content.media, the photo
 * inside each repeated card -> items[i].media. Logos, icons and nav images are never used.
 */
export function attachSourceImages(s: Section, f: LayoutFacts): void {
  const c = s.content;
  if (["navigation", "logo_cloud"].includes(s.role)) return;
  if (c.background && !c.background.src && f.cover) {
    const p = photoOf(f.cover);
    if (p) c.background = { ...c.background, src: p.src, kind: p.kind ?? "image", origin: "source" };
  }
  const photos = f.media.filter((m) => m.kind !== "logo" && !m.nav && photoOf(m) && m !== f.cover && !(f.cover && m.src === f.cover.src));
  const inBox = (m: MediaFact, b: { x: number; y: number; w: number; h: number }) => m.x + m.w / 2 >= b.x && m.x + m.w / 2 <= b.x + b.w && m.y + m.h / 2 >= b.y && m.y + m.h / 2 <= b.y + b.h;
  const cards = f.group?.items ?? [];
  const used = new Set<MediaFact>();
  if (c.items?.length && cards.length) {
    const wantsMedia = ["gallery", "product_grid", "team", "features", "testimonials", "content_list", "other"].includes(s.role);
    c.items.forEach((it, i) => {
      const box = cards[i];
      if (!box || it.media?.src) return;
      const m = photos.filter((p) => inBox(p, box) && !used.has(p)).sort((a, b) => b.w * b.h - a.w * a.h)[0];
      if (!m || (!it.media && (!wantsMedia || m.w * m.h < 12_000))) return;
      used.add(m);
      const p = photoOf(m)!;
      it.media = { ...(it.media ?? { alt: it.title ?? "Photo", aspect: `${Math.round(m.w)}/${Math.round(m.h)}` }), src: p.src, ...(p.kind ? { kind: p.kind } : {}), origin: "source" };
    });
  }
  if (c.media && !c.media.src) {
    const m = photos.filter((p) => !used.has(p) && !cards.some((b) => inBox(p, b))).sort((a, b) => b.w * b.h - a.w * a.h)[0];
    const p = m && photoOf(m);
    if (p) c.media = { ...c.media, src: p.src, ...(p.kind ? { kind: p.kind } : {}), origin: "source" };
  }
}

export function applyLayoutFacts(section: Section, facts: LayoutFacts, tokens: IrDesignTokens, opts: { first?: boolean; sourceImages?: boolean } = {}): Section {
  const s: Section = structuredClone(section);
  let f = facts;
  const c = s.content;
  const measured: NonNullable<Section["layout"]["measured"]> = { height: Math.round(f.h) };
  // Bars (announcement, header) keep their exact height; content is centred in them.
  if (f.h <= 160) measured.fixed = true;
  if (f.span && f.span > f.h + 8) measured.gap_after = Math.round(f.span - f.h);
  // Inner padding: from the section edge to the first / last visible thing in it.
  const boxes = [...f.texts, ...f.buttons, ...f.media.filter((m) => m !== f.cover), ...f.inputs, ...(f.group?.items ?? [])];
  if (boxes.length) {
    const top = Math.min(...boxes.map((b) => b.y));
    const bottom = Math.max(...boxes.map((b) => b.y + b.h));
    measured.pad_top = Math.max(0, Math.round(top));
    measured.pad_bottom = Math.max(0, Math.round(f.h - bottom));
  }

  // Background band: use the matching token (stays editable in "Giao diện"), else the measured colour.
  if (f.background && HEX.test(f.background) && !f.cover) {
    const token = nearestColorToken(f.background, tokens);
    if (token) {
      const isPage = token === "color.background";
      s.layout.background = { ...s.layout.background, kind: isPage ? "none" : "color", token: isPage ? "" : token };
    } else {
      s.layout.background = { ...s.layout.background, kind: "color", token: "" };
      measured.background = f.background.toLowerCase();
    }
  }
  const textColor = mainTextColor(f) ?? f.text_color ?? undefined;
  if (textColor && HEX.test(textColor) && !nearestColorToken(textColor, tokens, 24)) measured.text = textColor.toLowerCase();
  // The title box: the widest heading at (about) the largest size; split-letter headlines report
  // one box per letter, so prefer a real heading element when there is one.
  // Quote marks and other glyph-only boxes are decoration, not the heading.
  const words = f.texts.filter((t) => (t.chars ?? 3) > 2);
  const maxSize = Math.max(0, ...words.map((t) => t.size));
  const titleBox = [...words].filter((t) => t.size >= maxSize * 0.8).sort((a, b) => (b.heading ? 1 : 0) - (a.heading ? 1 : 0) || b.w - a.w)[0] ?? (f.largest_text && (f.largest_text.chars ?? 3) > 2 ? f.largest_text : undefined);
  if (titleBox && titleBox.size >= 28) {
    measured.title_size = Math.round(titleBox.size);
    measured.title_weight = Math.round(titleBox.weight / 100) * 100 || undefined;
    measured.title_width = Math.round(titleBox.w);
  }

  // Full-bleed photo/video behind the content: keep it as a background slot with the source's tones.
  if (f.cover) {
    const kind = f.cover.kind === "video" ? "video" : "image";
    c.background = { kind, alt: c.media?.alt ?? c.background?.alt ?? "Background", tones: f.cover.colors?.filter((x) => HEX.test(x)) };
    if (c.media && !c.media.src) delete c.media; // the AI's "hero image" slot is this background
    s.layout.background = { ...s.layout.background, kind: "image" };
    s.layout.width = "full_bleed";
    // Text on a photo/video: light on dark footage, dark on light footage.
    const tones = (f.cover.colors ?? []).map((x) => hexToRgb(x)).filter(Boolean) as [number, number, number][];
    const lum = tones.length ? tones.reduce((a, [r, g, b]) => a + (0.299 * r + 0.587 * g + 0.114 * b) / 255, 0) / tones.length : 0.3;
    measured.text = lum < 0.6 ? "#ffffff" : (textColor ?? "#111111").toLowerCase();
  } else {
    // A single large photo in the section: give its placeholder the source's tones and shape.
    const photo = f.media
      .filter((m) => m.kind !== "logo" && !m.nav && m.colors?.length)
      .sort((a, b) => b.w * b.h - a.w * a.h)[0];
    // A big photo the analysis left out (not one inside a repeated card): add a placeholder for it.
    const inItem = photo && f.group?.items.some((it) => photo.x >= it.x - 4 && photo.x + photo.w <= it.x + it.w + 4 && photo.y >= it.y - 4 && photo.y <= it.y + it.h);
    if (photo && !c.media && !inItem && photo.w * photo.h > 120_000 && !["navigation", "footer", "logo_cloud"].includes(s.role)) c.media = { alt: "Photo", aspect: "4/3" };
    if (photo && c.media && !c.media.src && photo.w * photo.h > 40_000) {
      c.media = { ...c.media, aspect: `${photo.w}/${photo.h}`, tones: photo.colors!.filter((x) => HEX.test(x)) };
      // Photo beside the text (not above/below it): two columns, on the photo's side.
      const textBeside = f.texts.some((t) => t.y < photo.y + photo.h && t.y + t.h > photo.y && (t.x > photo.x + photo.w || t.x + t.w < photo.x));
      if (textBeside && photo.w < 900) {
        s.layout.alignment = "split";
        measured.media_first = photo.x + photo.w / 2 < 720;
      }
    }
  }

  // A big coloured card inside the section (dark panel with text, image + text card).
  const panelBg = f.panel?.bg && HEX.test(f.panel.bg) ? f.panel.bg.toLowerCase() : undefined;
  if (f.panel && panelBg && f.panel.w >= 500 && !f.cover && s.role !== "footer" && s.role !== "navigation" && panelBg !== (f.background ?? "").toLowerCase()) {
    measured.panel = { background: panelBg, radius: Math.round(f.panel.radius), width: Math.round(f.panel.w), text: textOnPanel(f, f.panel) };
  }

  // Same number of cards / items as the source.
  const groupOk = !!f.group && Math.min(...f.group.items.map((i) => i.w)) >= Math.max(...f.group.items.map((i) => i.w)) * 0.6;
  if (!groupOk) f = { ...f, group: null, counts: { ...f.counts, cards: 0 } };
  // Generic "Item N" cards made up for a role default, where the source shows no repeated items: drop them.
  const generic = (it: NonNullable<typeof c.items>[number]) => /^Item \d+$/.test(it.title ?? "") && !it.description && !it.media && !it.links?.length;
  if (!f.group && c.items?.length && c.items.every(generic)) delete c.items;
  // Lists of rows (a column of links / entries per card): keep the number of lists AND rows.
  const rowsPer = f.group
    ? median(f.group.items.map((it) => f.buttons.filter((b) => !b.icon_only && b.x >= it.x - 2 && b.x < it.x + it.w && b.y >= it.y - 2 && b.y < it.y + it.h).length))
    : 0;
  if (f.group && f.counts.cards >= 2 && rowsPer >= 3 && s.role !== "footer" && s.role !== "navigation") {
    measured.lists = f.counts.cards;
    if (s.role !== "content_list" && s.role !== "data_table") s.role = "content_list";
    // Lists already built per list (list_N_items) keep their own rows.
    if (!c.items?.some((it) => it.group)) c.items = fitItems(c.items, f.counts.cards * Math.min(rowsPer, 12));
  } else if (f.group && f.counts.cards >= 2 && s.role !== "footer" && s.role !== "navigation") {
    c.items = fitItems(c.items, f.counts.cards);
  }

  // Buttons: filled / outline / text, as on the source.
  const looks = buttonStyles(f);
  // The source has real buttons here but the analysis gave plain links: turn the first ones into actions.
  const realButtons = looks.filter((v) => v !== "ghost").length;
  if (!c.actions?.length && realButtons && c.links?.length && s.role !== "navigation" && s.role !== "footer") {
    c.actions = c.links.slice(0, realButtons);
    c.links = c.links.slice(realButtons);
    if (!c.links.length) delete c.links;
  }
  if (c.actions?.length && looks.length) {
    c.actions = c.actions.map((a, i) => ({ ...a, variant: looks[i] ?? a.variant }));
  }

  // Navigation: one link per source link, menus get a chevron.
  if (s.role === "navigation" && c.links?.length && f.counts.dropdowns > 0) {
    c.links = c.links.map((l, i) => (i < f.counts.dropdowns ? { ...l, icon: l.icon ?? "chevron-down" } : l));
  }
  if (f.inputs.some((i) => i.type === "search") && !c.fields?.some((x) => x.type === "search")) {
    c.fields = [...(c.fields ?? []), { name: "q", label: "Search", type: "search", placeholder: "Search..." }];
  }

  // A thin bar at the very top (announcement) renders as a one-line banner.
  if ((opts.first || f.y < 80) && f.h <= 72 && s.role !== "navigation" && s.role !== "footer") s.variant = "banner";

  const itemBg = cssColorToHex(f.group?.item_bg);
  if (itemBg && s.role !== "navigation" && s.role !== "footer") measured.item_background = itemBg;
  if (f.group && f.group.w > 0) measured.content_width = Math.round(f.group.w);
  if (f.group && s.role !== "footer" && s.role !== "navigation" && !measured.lists) {
    const hs = f.group.items.map((it) => it.h).sort((a, b) => a - b);
    measured.item_height = Math.round(hs[Math.floor(hs.length / 2)]);
  }
  // Items laid out in one row on the source: same number of columns at wide size.
  if (f.group && f.group.items.length >= 2) {
    const rowY = f.group.items[0].y;
    const perRow = f.group.items.filter((it) => Math.abs(it.y - rowY) < 12).length;
    if (perRow >= 2) {
      const wide = Math.min(6, perRow);
      s.layout.columns = { compact: Math.min(s.layout.columns.compact, 2), regular: Math.min(Math.max(s.layout.columns.regular, 2), wide), wide };
    }
  }
  // Footer link columns: headings on one row.
  if (s.role === "footer") {
    // No logo and nothing left of the first column heading: no brand column.
    const firstHead = f.texts.filter((t) => t.heading > 0 || t.weight >= 600).sort((a, b) => a.x - b.x)[0];
    const hasLogo = f.media.some((m) => m.kind === "logo" && (!firstHead || m.x < firstHead.x));
    if (!hasLogo && !c.brand?.logo && !c.subtitle && firstHead && firstHead.x < 260) measured.no_brand = true;
    const heads = f.texts.filter((t) => (t.heading > 0 || t.weight >= 600) && !t.link);
    const row = heads.length ? heads.filter((t) => Math.abs(t.y - heads[0].y) < 12) : [];
    const cols = (c.items?.length ?? 0) || row.length;
    if (row.length >= 2 && cols >= 2) {
      const wide = Math.min(6, cols);
      s.layout.columns = { compact: 2, regular: Math.min(3, wide), wide };
    }
  }
  // Where the main heading sits in a tall band (a cover hero puts it near the top, not centred).
  if (titleBox && f.h > 500) measured.title_top = Math.max(0, Math.round(titleBox.y));
  s.layout.measured = measured;
  if (opts.sourceImages !== false) attachSourceImages(s, f);
  return s;
}
