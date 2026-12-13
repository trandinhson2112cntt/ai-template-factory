// TypeScript view of the UI IR (repo: schema/ui-ir.schema.json, source of truth
// spec/src/ui-ir.mjs). Platform-neutral: this folder (src/core) must never import
// React, Next.js or CSS, so a future Expo / React Native target can reuse it as is.

export const SECTION_ROLES = [
  "navigation", "hero", "logo_cloud", "features", "steps", "stats", "testimonials",
  "pricing", "faq", "call_to_action", "gallery", "content_list", "team", "contact",
  "newsletter", "product_grid", "rich_content", "form", "footer", "other",
  // Added in UI IR 0.2 (spec/src/ui-ir.mjs on the step 2 branch): app-like sections.
  "product_detail", "cart", "auth", "dashboard_widgets", "data_table", "settings", "empty_state",
] as const;
export type SectionRole = (typeof SECTION_ROLES)[number];

export const PRIMITIVES = [
  "text", "heading", "button", "link", "icon", "image", "video", "avatar", "badge",
  "card", "list", "grid", "carousel", "tabs", "accordion", "input", "select", "checkbox",
  "switch", "form", "table", "code_block", "divider", "navigation_bar", "tab_bar", "menu",
  "modal", "toast", "progress", "rating", "map", "custom",
] as const;
export type Primitive = (typeof PRIMITIVES)[number];

/** Name of a design token, e.g. "color.surface", "space.6", "radius.md". */
export type TokenRef = string;

export interface IrLayout {
  direction: "vertical" | "horizontal";
  columns: { compact: number; regular: number; wide: number };
  alignment: "start" | "center" | "split" | "mixed";
  width: "full_bleed" | "contained" | "narrow";
  background: { kind: "none" | "color" | "gradient" | "image" | "pattern"; token: TokenRef; description: string };
  padding_y: TokenRef;
  gap: TokenRef;
  description: string;
}

export interface IrNode {
  primitive: Primitive;
  role: string;
  count: number;
  variant: string;
  style_tokens: TokenRef[];
  notes: string;
}

export type IrSlotKind =
  | "text" | "rich_text" | "image" | "icon" | "link" | "list" | "number"
  | "logo" | "video" | "form" | "price" | "date";

export interface IrContentSlot { name: string; kind: IrSlotKind; placeholder: string }

// Motion (IR 0.3). Optional here so IR 0.1/0.2 files still apply.
export type IrAnimationTrigger = "load" | "scroll_into_view" | "scroll_progress" | "hover" | "click" | "loop";
export type IrAnimationEffect =
  | "fade" | "fade_up" | "fade_down" | "fade_left" | "fade_right" | "scale" | "blur" | "clip" | "slide"
  | "parallax" | "marquee" | "float" | "pulse" | "rotate" | "counter" | "typewriter" | "lift" | "glow" | "color_shift" | "other";
export interface IrAnimation {
  trigger: IrAnimationTrigger;
  effect: IrAnimationEffect;
  target: string;
  duration_ms: number;
  delay_ms: number;
  stagger_ms: number;
  easing: string;
  notes: string;
}

export interface IrSection {
  index: number;
  role: SectionRole;
  name: string;
  purpose: string;
  layout: IrLayout;
  nodes: IrNode[];
  content_slots: IrContentSlot[];
  interactions: string[];
  animations?: IrAnimation[];
  confidence: number;
  notes: string;
}

export interface IrScreen {
  id: string;
  name: string;
  kind: "marketing_page" | "list" | "detail" | "form" | "dashboard" | "auth" | "settings" | "checkout" | "cart" | "profile" | "other";
  sections: IrSection[];
}

export type TypeRole = "display" | "h1" | "h2" | "h3" | "h4" | "body_lg" | "body" | "small" | "caption" | "button";

export interface IrDesignTokens {
  color: {
    background: string; surface: string; text: string; text_muted: string;
    primary: string; on_primary: string; accent: string; border: string;
    extra: { name: string; hex: string }[];
  };
  typography: {
    heading_family: string; body_family: string; mono_family: string;
    scale: { role: TypeRole; size: number; weight: number; line_height: number }[];
  };
  space: { base_unit: number; scale: number[] };
  radius: { sm: number; md: number; lg: number; pill_used: boolean };
  elevation: { level: number; y: number; blur: number; color: string }[];
  color_scheme: "light" | "dark";
  motion?: {
    fast_ms: number; normal_ms: number; slow_ms: number; easing: string;
    intensity: "none" | "subtle" | "moderate" | "expressive"; respects_reduced_motion: boolean;
  };
}

/** Measured by the crawler (core/src/layout.rs), not by the AI: geometry, counts and colours of one
 *  screenshot section. y values are relative to the section top. No source text; image URLs
 *  (media[].src / poster) only so demo pages can show the source's photos (see fidelity.ts). */
export interface LayoutBox { x: number; y: number; w: number; h: number }
export interface LayoutFacts {
  index: number;
  y: number;
  h: number;
  /** Height up to the next section (includes the margin between blocks). */
  span?: number;
  background: string | null;
  text_color: string | null;
  cover: (LayoutBox & { kind: "image" | "video" | "canvas"; colors?: string[]; src?: string; poster?: string }) | null;
  largest_text: (LayoutBox & { size: number; weight: number; chars: number; align: string; color: string }) | null;
  texts: (LayoutBox & { size: number; weight: number; chars: number; align: string; color: string; heading: number; link: boolean; nav: boolean })[];
  buttons: (LayoutBox & { chars: number; icon_only: boolean; card?: boolean; has_media?: boolean; button: boolean; filled: boolean; bordered?: boolean; bg: string | null; color: string; radius: number; nav: boolean; dropdown: boolean })[];
  media: (LayoutBox & { kind: "image" | "video" | "canvas" | "logo"; colors?: string[]; radius: number; nav: boolean; src?: string; poster?: string; background?: boolean })[];
  inputs: (LayoutBox & { type: string; radius: number; border: string | null; nav: boolean })[];
  panel?: (LayoutBox & { bg: string | null; radius: number }) | null;
  group: (LayoutBox & { items: LayoutBox[]; item_bg: string | null; item_radius: number; item_blur: boolean }) | null;
  counts: { texts: number; links: number; dropdowns: number; buttons: number; filled_buttons: number; media: number; inputs: number; cards: number };
}

export interface UiIr {
  ir_version?: string;
  source?: {
    platform: string; url?: string; viewport?: string; captured_at?: string;
    layout?: { viewport_width: number; page_height?: number; sections: LayoutFacts[] };
  };
  app: { kind: string; summary: string; language: string; style_keywords: string[] };
  design_tokens: IrDesignTokens;
  screens: IrScreen[];
  notes_for_generators: string[];
}
