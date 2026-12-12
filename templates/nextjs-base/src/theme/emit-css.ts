// Web-only: ThemeTokens -> src/theme/tokens.css.
// Two layers of variables:
//   1. IR-named variables (--color-surface, --space-6, --radius-md, --elevation-1)
//      so any IR token ref maps mechanically (tokenVar()).
//   2. shadcn variables (--background, --primary, --card, ...) aliased to layer 1,
//      so stock shadcn components pick up the theme with zero edits.
import { type ThemeTokens, tokenVar } from "../core/tokens.ts";

const GENERIC = new Set(["serif", "sans-serif", "monospace", "system-ui", "ui-monospace", "ui-sans-serif", "ui-serif"]);

function fontStack(family: string, fallback: string): string {
  const f = family.trim();
  const head = GENERIC.has(f) ? f : `"${f.replace(/"/g, "")}"`;
  return `${head}, ${fallback}`;
}

export function emitCss(t: ThemeTokens, header = ""): string {
  const v: string[] = [];
  for (const [name, hex] of Object.entries(t.color)) v.push(`${tokenVar(`color.${name}`)}: ${hex};`);
  t.space.forEach((px, i) => v.push(`--space-${i}: ${px}px;`));
  v.push(`--radius-sm: ${t.radius.sm}px;`, `--radius-md: ${t.radius.md}px;`, `--radius-lg: ${t.radius.lg}px;`, `--radius-pill: 9999px;`);
  for (const e of t.elevation) v.push(`--elevation-${e.level}: 0 ${e.y}px ${e.blur}px ${e.color};`);
  v.push(
    `--font-heading: ${fontStack(t.font.heading, "ui-sans-serif, system-ui, sans-serif")};`,
    `--font-body: ${fontStack(t.font.body, "ui-sans-serif, system-ui, sans-serif")};`,
    `--font-mono: ${fontStack(t.font.mono, "ui-monospace, SFMono-Regular, monospace")};`,
  );
  const m = t.motion ?? { fast: 150, normal: 250, slow: 500, easing: "ease-out", intensity: "subtle" };
  v.push(`--motion-fast: ${m.fast}ms;`, `--motion-normal: ${m.normal}ms;`, `--motion-slow: ${m.slow}ms;`, `--motion-easing: ${m.easing};`);
  for (const [role, s] of Object.entries(t.type)) {
    const r = role.replace(/_/g, "-");
    v.push(`--type-${r}-size: ${s.size}px;`, `--type-${r}-weight: ${s.weight};`, `--type-${r}-leading: ${s.lineHeight};`);
  }
  // shadcn aliases
  v.push(
    "",
    "/* shadcn/ui aliases */",
    "--background: var(--color-background);",
    "--foreground: var(--color-text);",
    "--card: var(--color-surface);",
    "--card-foreground: var(--color-on-surface);",
    "--popover: var(--color-surface);",
    "--popover-foreground: var(--color-on-surface);",
    "--primary: var(--color-primary);",
    "--primary-foreground: var(--color-on-primary);",
    "--secondary: color-mix(in oklab, var(--color-surface) 85%, var(--color-text) 15%);",
    "--secondary-foreground: var(--color-text);",
    "--muted: color-mix(in oklab, var(--color-background) 90%, var(--color-text) 10%);",
    "--muted-foreground: var(--color-text-muted);",
    "--accent: var(--color-accent);",
    "--accent-foreground: var(--color-on-accent);",
    "--destructive: #dc2626;",
    "--border: var(--color-border);",
    "--input: var(--color-border);",
    "--ring: var(--color-primary);",
    "--radius: var(--radius-md);",
  );

  return `${header}:root {\n  color-scheme: ${t.scheme};\n${v.map((l) => (l ? `  ${l}` : "")).join("\n")}\n}\n`;
}

/**
 * Google Fonts stylesheet URLs for the families in use, one per family so a
 * family that lacks a requested weight does not break the others. Best effort:
 * a generator may replace this with self-hosted fonts.
 */
export function googleFontsHrefs(t: ThemeTokens): string[] {
  const want = new Map<string, string>();
  for (const f of [t.font.heading, t.font.body]) if (f && !GENERIC.has(f)) want.set(f, ":wght@400;500;600;700");
  if (t.font.mono && !GENERIC.has(t.font.mono) && !want.has(t.font.mono)) want.set(t.font.mono, "");
  return [...want].map(([f, w]) => `https://fonts.googleapis.com/css2?family=${encodeURIComponent(f).replace(/%20/g, "+")}${w}&display=swap`);
}
