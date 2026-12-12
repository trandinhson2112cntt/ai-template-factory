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

export function applyLayoutFacts(section: Section, f: LayoutFacts, tokens: IrDesignTokens, opts: { first?: boolean } = {}): Section {
  const s: Section = structuredClone(section);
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
  if (f.text_color && HEX.test(f.text_color) && !nearestColorToken(f.text_color, tokens, 24)) measured.text = f.text_color.toLowerCase();
  if (f.largest_text && f.largest_text.size >= 28) {
    measured.title_size = Math.round(f.largest_text.size);
    measured.title_weight = Math.round(f.largest_text.weight / 100) * 100 || undefined;
    measured.title_width = Math.round(f.largest_text.w);
  }

  // Full-bleed photo/video behind the content: keep it as a background slot with the source's tones.
  if (f.cover) {
    const kind = f.cover.kind === "video" ? "video" : "image";
    c.background = { kind, alt: c.media?.alt ?? c.background?.alt ?? "Background", tones: f.cover.colors?.filter((x) => HEX.test(x)) };
    if (c.media && !c.media.src) delete c.media; // the AI's "hero image" slot is this background
    s.layout.background = { ...s.layout.background, kind: "image" };
    s.layout.width = "full_bleed";
    if (f.text_color && HEX.test(f.text_color)) measured.text = f.text_color.toLowerCase();
  } else {
    // A single large photo in the section: give its placeholder the source's tones and shape.
    const photo = f.media
      .filter((m) => m.kind !== "logo" && !m.nav && m.colors?.length)
      .sort((a, b) => b.w * b.h - a.w * a.h)[0];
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

  // Same number of cards / items as the source.
  if (f.group && f.counts.cards >= 2 && s.role !== "footer" && s.role !== "navigation") {
    c.items = fitItems(c.items, f.counts.cards);
  }

  // Buttons: filled / outline / text, as on the source.
  const looks = buttonStyles(f);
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
  if (opts.first && f.h <= 72 && s.role !== "navigation") s.variant = "banner";

  const itemBg = cssColorToHex(f.group?.item_bg);
  if (itemBg && s.role !== "navigation" && s.role !== "footer") measured.item_background = itemBg;
  if (f.group && f.group.w > 0) measured.content_width = Math.round(f.group.w);
  if (f.group && s.role !== "footer" && s.role !== "navigation") {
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
  // Where the main heading sits in a tall band (a cover hero puts it near the top, not centred).
  if (f.largest_text && f.h > 500) measured.title_top = Math.max(0, Math.round(f.largest_text.y));
  s.layout.measured = measured;
  return s;
}
