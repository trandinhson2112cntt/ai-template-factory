// Per-section look of the building blocks (image, card, text, button, item layout, navigation,
// footer): a variant picked from a small library plus a few adjustable values (radius, border,
// shadow, size). Stored in site.json as section.style, edited in the desktop app, rendered by
// SectionShell as data attributes + CSS variables (see globals.css "Block styles").
// Platform-neutral (no React/Next): a mobile generator can map the same values.
import { z } from "zod";

const Hex = z.string().regex(/^#[0-9a-fA-F]{6}$/);
export const SHADOWS = ["none", "sm", "md", "lg", "xl"] as const;
const Shadow = z.enum(SHADOWS);
const Radius = z.number().min(0).max(999).describe("Corner radius, px (999 = fully round)");
const BorderWidth = z.number().min(0).max(16).describe("Border width, px");

export const IMAGE_VARIANTS = ["default", "plain", "rounded", "soft", "circle", "framed", "polaroid", "tilted", "outline_offset"] as const;
export const CARD_VARIANTS = ["default", "elevated", "outline", "filled", "glass", "minimal", "accent_top", "gradient", "inverted"] as const;
export const TEXT_VARIANTS = ["default", "display", "elegant", "compact", "accent", "uppercase"] as const;
export const BUTTON_VARIANTS = ["default", "solid", "outline", "ghost", "pill", "square", "gradient", "raised", "underline"] as const;
export const ITEMS_LAYOUTS = ["grid", "carousel", "list"] as const;
export const NAV_VARIANTS = ["default", "centered", "split", "floating", "minimal", "underline"] as const;
export const FOOTER_VARIANTS = ["default", "centered", "minimal", "big_brand"] as const;

export const ImageStyle = z.object({
  variant: z.enum(IMAGE_VARIANTS).optional(),
  radius: Radius.optional(),
  border_width: BorderWidth.optional(),
  border_color: Hex.optional(),
  shadow: Shadow.optional(),
  aspect: z.string().regex(/^\d+(\.\d+)?\/\d+(\.\d+)?$/).optional().describe("Override aspect ratio, e.g. '16/9'"),
  fit: z.enum(["cover", "contain"]).optional(),
  hover_zoom: z.boolean().optional(),
});

export const CardStyle = z.object({
  variant: z.enum(CARD_VARIANTS).optional(),
  radius: Radius.optional(),
  border_width: BorderWidth.optional(),
  border_color: Hex.optional(),
  shadow: Shadow.optional(),
  padding: z.enum(["sm", "md", "lg"]).optional(),
  align: z.enum(["start", "center"]).optional(),
});

export const TextStyle = z.object({
  variant: z.enum(TEXT_VARIANTS).optional(),
  align: z.enum(["start", "center", "end"]).optional(),
  title_scale: z.number().min(0.5).max(2.5).optional().describe("Multiplier on the heading size"),
  title_weight: z.number().int().min(100).max(900).optional(),
  color: z.enum(["default", "primary", "muted", "accent"]).optional().describe("Heading colour"),
  eyebrow: z.enum(["plain", "pill", "line"]).optional(),
});

export const ButtonStyle = z.object({
  variant: z.enum(BUTTON_VARIANTS).optional(),
  size: z.enum(["sm", "md", "lg", "xl"]).optional(),
  radius: Radius.optional(),
  border_width: BorderWidth.optional(),
  shadow: Shadow.optional(),
  uppercase: z.boolean().optional(),
  full_width: z.boolean().optional(),
});

export const ItemsStyle = z.object({
  layout: z.enum(ITEMS_LAYOUTS).optional().describe("How repeated items (cards, photos, quotes) are laid out"),
  per_view: z.number().int().min(1).max(6).optional().describe("Carousel: items visible at once on wide screens"),
  autoplay: z.boolean().optional(),
  gap: z.enum(["sm", "md", "lg"]).optional(),
});

export const NavStyle = z.object({
  variant: z.enum(NAV_VARIANTS).optional(),
  sticky: z.boolean().optional(),
  border: z.boolean().optional(),
  shadow: Shadow.optional(),
});

export const FooterStyle = z.object({
  variant: z.enum(FOOTER_VARIANTS).optional(),
  inverted: z.boolean().optional().describe("Dark band (text colour as background)"),
});

export const SectionStyle = z.object({
  image: ImageStyle.optional(),
  card: CardStyle.optional(),
  text: TextStyle.optional(),
  button: ButtonStyle.optional(),
  items: ItemsStyle.optional(),
  nav: NavStyle.optional(),
  footer: FooterStyle.optional(),
});

export type SectionStyle = z.infer<typeof SectionStyle>;

const px = (n: number | undefined) => (n === undefined ? undefined : `${n}px`);
const SHADOW_CSS: Record<(typeof SHADOWS)[number], string> = {
  none: "none",
  sm: "0 1px 2px rgb(0 0 0 / 0.08), 0 1px 3px rgb(0 0 0 / 0.06)",
  md: "0 4px 12px rgb(0 0 0 / 0.10), 0 2px 4px rgb(0 0 0 / 0.06)",
  lg: "0 12px 28px rgb(0 0 0 / 0.14), 0 4px 10px rgb(0 0 0 / 0.08)",
  xl: "0 24px 60px rgb(0 0 0 / 0.20), 0 8px 20px rgb(0 0 0 / 0.10)",
};
export const shadowCss = (s?: (typeof SHADOWS)[number]) => (s ? SHADOW_CSS[s] : undefined);

/** Data attributes + CSS variables for a section's style (read by globals.css). */
export function styleAttrs(st: SectionStyle | undefined): { attrs: Record<string, string | undefined>; vars: Record<string, string> } {
  const attrs: Record<string, string | undefined> = {};
  const vars: Record<string, string | undefined> = {};
  if (!st) return { attrs, vars: {} };
  const { image: im, card: cd, text: tx, button: bt, items: it } = st;
  if (im) {
    attrs["data-st-img"] = im.variant ?? "default";
    if (im.hover_zoom) attrs["data-st-img-zoom"] = "";
    if (im.fit) attrs["data-st-img-fit"] = im.fit;
    Object.assign(vars, { "--st-img-r": px(im.radius), "--st-img-bw": px(im.border_width), "--st-img-bc": im.border_color, "--st-img-sh": shadowCss(im.shadow), "--st-img-aspect": im.aspect });
  }
  if (cd) {
    attrs["data-st-card"] = cd.variant ?? "default";
    if (cd.padding) attrs["data-st-card-pad"] = cd.padding;
    if (cd.align) attrs["data-st-card-align"] = cd.align;
    Object.assign(vars, { "--st-card-r": px(cd.radius), "--st-card-bw": px(cd.border_width), "--st-card-bc": cd.border_color, "--st-card-sh": shadowCss(cd.shadow) });
  }
  if (tx) {
    attrs["data-st-text"] = tx.variant ?? "default";
    if (tx.align) attrs["data-st-align"] = tx.align;
    if (tx.color && tx.color !== "default") attrs["data-st-title-color"] = tx.color;
    if (tx.eyebrow && tx.eyebrow !== "plain") attrs["data-st-eyebrow"] = tx.eyebrow;
    Object.assign(vars, { "--st-title-scale": tx.title_scale?.toString(), "--st-title-w": tx.title_weight?.toString() });
  }
  if (bt) {
    attrs["data-st-btn"] = bt.variant ?? "default";
    if (bt.size) attrs["data-st-btn-size"] = bt.size;
    if (bt.uppercase) attrs["data-st-btn-upper"] = "";
    if (bt.full_width) attrs["data-st-btn-full"] = "";
    Object.assign(vars, { "--st-btn-r": px(bt.radius), "--st-btn-bw": px(bt.border_width), "--st-btn-sh": shadowCss(bt.shadow) });
  }
  if (it?.layout && it.layout !== "grid") attrs["data-st-items"] = it.layout;
  if (it?.gap) attrs["data-st-gap"] = it.gap;
  if (it?.per_view) vars["--st-per-view"] = String(it.per_view);
  const set = Object.fromEntries(Object.entries(vars).filter(([, v]) => v !== undefined)) as Record<string, string>;
  // A presence attribute per value that is set, so CSS only overrides what the user changed
  // ("--st-img-r" -> data-st-img-r); everything else keeps the variant's / template's look.
  for (const k of Object.keys(set)) attrs[`data-${k.slice(2)}`] = "";
  return { attrs, vars: set };
}
