// Normalised design tokens: IR design_tokens -> a flat, complete token set with
// sensible fallbacks. Platform-neutral. Web emits CSS variables from this
// (src/theme/emit-css.ts); a mobile target would emit a TS theme object.
import type { IrDesignTokens, TypeRole } from "./ir.ts";

export interface ThemeTokens {
  scheme: "light" | "dark";
  /** Semantic colour roles; names follow the IR (color.<name>). */
  color: Record<string, string>;
  font: { heading: string; body: string; mono: string };
  type: Record<TypeRole, { size: number; weight: number; lineHeight: number }>;
  /** space.i -> px */
  space: number[];
  radius: { sm: number; md: number; lg: number; pill: number };
  elevation: { level: number; y: number; blur: number; color: string }[];
  motion: { fast: number; normal: number; slow: number; easing: string; intensity: "none" | "subtle" | "moderate" | "expressive" };
}

const DEFAULT_TYPE: ThemeTokens["type"] = {
  display: { size: 60, weight: 700, lineHeight: 1.05 },
  h1: { size: 44, weight: 700, lineHeight: 1.1 },
  h2: { size: 32, weight: 700, lineHeight: 1.2 },
  h3: { size: 22, weight: 600, lineHeight: 1.3 },
  h4: { size: 18, weight: 600, lineHeight: 1.4 },
  body_lg: { size: 18, weight: 400, lineHeight: 1.6 },
  body: { size: 16, weight: 400, lineHeight: 1.6 },
  small: { size: 14, weight: 400, lineHeight: 1.5 },
  caption: { size: 12, weight: 400, lineHeight: 1.4 },
  button: { size: 15, weight: 500, lineHeight: 1.2 },
};

const DEFAULT_SPACE = [0, 4, 8, 12, 16, 24, 32, 48, 64, 96, 128];

export function hexToRgb(hex: string): [number, number, number] | null {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  let h = m[1];
  if (h.length === 3) h = h.split("").map((c) => c + c).join("");
  const n = parseInt(h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** WCAG relative luminance, 0..1 */
export function luminance(hex: string): number {
  const rgb = hexToRgb(hex);
  if (!rgb) return 0.5;
  const [r, g, b] = rgb.map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Readable text colour on top of `bg`. */
export function onColor(bg: string, light = "#ffffff", dark = "#111111"): string {
  return luminance(bg) > 0.45 ? dark : light;
}

/** Interpolate the size scale so a missing role gets a value between its neighbours. */
function fillTypeScale(scale: IrDesignTokens["typography"]["scale"]): ThemeTokens["type"] {
  const out = { ...DEFAULT_TYPE };
  const given = new Map(scale.map((s) => [s.role, s]));
  // If the source measured a body size, rescale defaults around it.
  const body = given.get("body") ?? given.get("body_lg") ?? given.get("small");
  const ratio = body ? body.size / (given.has("body") ? 16 : given.has("body_lg") ? 18 : 14) : 1;
  for (const role of Object.keys(out) as TypeRole[]) {
    const g = given.get(role);
    out[role] = g
      ? { size: g.size, weight: g.weight, lineHeight: g.line_height }
      : { ...DEFAULT_TYPE[role], size: Math.round(DEFAULT_TYPE[role].size * ratio) };
  }
  // Keep headings monotonic: h1 >= h2 >= h3 >= h4, display >= h1.
  const order: TypeRole[] = ["display", "h1", "h2", "h3", "h4"];
  for (let i = order.length - 2; i >= 0; i--) {
    const a = out[order[i]], b = out[order[i + 1]];
    if (!given.has(order[i]) && a.size < b.size) a.size = Math.round(b.size * 1.25);
  }
  return out;
}

export function resolveTokens(t: IrDesignTokens): ThemeTokens {
  const c = t.color;
  const extra = Object.fromEntries(c.extra.map((e) => [e.name, e.hex]));
  const color: Record<string, string> = {
    background: c.background,
    surface: c.surface,
    text: c.text,
    text_muted: c.text_muted,
    primary: c.primary,
    on_primary: c.on_primary || onColor(c.primary),
    accent: c.accent,
    on_accent: extra.on_accent ?? onColor(c.accent),
    border: c.border,
    on_surface: extra.on_surface ?? c.text,
    ...extra,
  };
  // Every colour that can be a background gets a readable "on_" partner, so a
  // section on any colour token (color.X) always has text colour color.on_X.
  for (const [name, hex] of Object.entries(color)) {
    if (!name.startsWith("on_") && !(`on_${name}` in color)) color[`on_${name}`] = name === "background" || name === "surface" ? c.text : onColor(hex);
  }
  const space = t.space.scale.length >= 4 ? [...t.space.scale] : DEFAULT_SPACE;
  // Generators may reference space.N beyond what was measured; extend geometrically.
  while (space.length < 11) space.push(Math.round(space[space.length - 1] * 1.5));
  return {
    scheme: t.color_scheme,
    color,
    font: {
      heading: t.typography.heading_family || "system-ui",
      body: t.typography.body_family || "system-ui",
      mono: t.typography.mono_family || "ui-monospace",
    },
    type: fillTypeScale(t.typography.scale),
    space,
    radius: { sm: t.radius.sm, md: t.radius.md, lg: t.radius.lg, pill: 9999 },
    elevation: t.elevation.length
      ? [...t.elevation].sort((a, b) => a.level - b.level)
      : [{ level: 1, y: 1, blur: 3, color: "rgba(0,0,0,0.12)" }, { level: 2, y: 8, blur: 24, color: "rgba(0,0,0,0.12)" }],
    motion: {
      fast: t.motion?.fast_ms ?? 150,
      normal: t.motion?.normal_ms ?? 250,
      slow: t.motion?.slow_ms ?? 500,
      easing: safeEasing(t.motion?.easing),
      intensity: t.motion?.intensity ?? "subtle",
    },
  };
}

/** Only accept easings every platform can express: CSS keywords or cubic-bezier with 4 numbers. */
export function safeEasing(e: string | undefined): string {
  const v = (e ?? "").trim();
  if (/^(linear|ease|ease-in|ease-out|ease-in-out)$/.test(v)) return v;
  if (/^cubic-bezier\(\s*-?[\d.]+\s*,\s*-?[\d.]+\s*,\s*-?[\d.]+\s*,\s*-?[\d.]+\s*\)$/.test(v)) return v;
  return "cubic-bezier(0.16, 1, 0.3, 1)";
}

/** "color.surface" -> "--color-surface", "space.6" -> "--space-6". Same rule everywhere. */
export function tokenVar(ref: string): string | null {
  const m = /^(color|space|radius|elevation|typography|type|font|motion)\.([a-z0-9_]+)$/i.exec(ref.trim());
  if (!m) return null;
  return `--${m[1]}-${m[2].replace(/_/g, "-")}`;
}
