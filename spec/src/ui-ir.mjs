// UI IR: structure of one screen, as returned by the page analysis step.
// Moved here from sidecar/schema.mjs so every spec shares one source of truth.
import { z } from "zod";
import { Hex, PerSizeClass, Primitive } from "./common.mjs";

export const IR_VERSION = "0.3";

// Token refs are plain strings here (not regex-checked) because this schema is also the
// structured-output format sent to Claude; TemplateSpec validation checks them against the Style Guide.
const TokenRefLoose = z.string().describe("Token reference, e.g. 'color.surface', 'type.h1', 'space.4', 'radius.md'; empty string if none");

export const SectionRole = z.enum([
  "navigation", "hero", "logo_cloud", "features", "steps", "stats", "testimonials",
  "pricing", "faq", "call_to_action", "gallery", "content_list", "team", "contact",
  "newsletter", "product_grid", "product_detail", "cart", "rich_content", "form",
  "auth", "dashboard_widgets", "data_table", "settings", "empty_state", "footer", "other",
]);

export const Layout = z.object({
  direction: z.enum(["vertical", "horizontal"]).describe("Main stacking direction at wide size"),
  columns: PerSizeClass(z.number().int()).describe("Main grid columns per size class; infer compact/regular if not visible"),
  alignment: z.enum(["start", "center", "split", "mixed"]),
  width: z.enum(["full_bleed", "contained", "narrow"]),
  background: z.object({
    kind: z.enum(["none", "color", "gradient", "image", "pattern"]),
    token: TokenRefLoose,
    description: z.string(),
  }),
  padding_y: TokenRefLoose,
  gap: TokenRefLoose,
  description: z.string().describe("How the section is arranged, in plain words"),
});

export const Node = z.object({
  primitive: Primitive,
  role: z.string().describe("Semantic role, e.g. 'primary_action', 'feature_card', 'section_title'"),
  count: z.number().int().describe("How many repeat"),
  variant: z.string().describe("Component variant name from the Style Guide, e.g. 'filled', 'outline'; empty if default"),
  style_tokens: z.array(TokenRefLoose),
  notes: z.string(),
});

export const Slot = z.object({
  name: z.string(),
  kind: z.enum(["text", "rich_text", "image", "icon", "link", "list", "number", "logo", "video", "form", "price", "date"]),
  placeholder: z.string().describe("New copy in the page language, about as long as the source text; never copied text"),
});

// Motion, added in IR 0.3. Captured by the crawler (CSS transitions/keyframes, document.getAnimations(),
// reveal-on-scroll before/after snapshots, hover sampling, hero frames) and described by Claude.
export const AnimationTrigger = z.enum(["load", "scroll_into_view", "scroll_progress", "hover", "click", "loop"]);
export const AnimationEffect = z.enum([
  "fade", "fade_up", "fade_down", "fade_left", "fade_right", "scale", "blur", "clip", "slide",
  "parallax", "marquee", "float", "pulse", "rotate", "counter", "typewriter", "lift", "glow", "color_shift", "other",
]);
export const Animation = z.object({
  trigger: AnimationTrigger,
  effect: AnimationEffect,
  target: z.string().describe("Which node role it applies to, e.g. 'feature_card', 'section_title', 'whole_section'"),
  duration_ms: z.number().int(),
  delay_ms: z.number().int(),
  stagger_ms: z.number().int().describe("Delay between repeated items; 0 if none"),
  easing: z.string().describe("'ease-out', 'linear', or 'cubic-bezier(a, b, c, d)'"),
  notes: z.string(),
});

export const Section = z.object({
  index: z.number().int(),
  role: SectionRole,
  name: z.string().describe("Short human name, e.g. 'Hero with product screenshot'"),
  purpose: z.string(),
  layout: Layout,
  nodes: z.array(Node),
  content_slots: z.array(Slot),
  interactions: z.array(z.string()).describe("Behaviour, e.g. 'accordion expands one item', 'sticky on scroll'"),
  animations: z.array(Animation).describe("Only motion that was observed (motion data or hero frames); empty if none"),
  confidence: z.number().describe("0..1"),
  notes: z.string(),
});

export const ScreenKind = z.enum([
  "marketing_page", "list", "detail", "form", "dashboard", "auth", "settings", "checkout", "cart", "profile", "other",
]);

export const UiScreen = z.object({
  id: z.string().describe("snake_case id"),
  name: z.string(),
  kind: ScreenKind,
  sections: z.array(Section),
});

/** What the analysis step returns for one captured URL (wrapped with ir_version + source by the caller). */
export const AnalysisSchema = z.object({
  app: z.object({
    kind: z.enum(["landing", "saas_marketing", "docs", "dashboard", "ecommerce", "blog", "portfolio", "other"]),
    summary: z.string(),
    language: z.string(),
    style_keywords: z.array(z.string()),
  }),
  design_tokens: z.object({
    color: z.object({
      background: Hex, surface: Hex, text: Hex, text_muted: Hex,
      primary: Hex, on_primary: Hex, accent: Hex, border: Hex,
      extra: z.array(z.object({ name: z.string(), hex: Hex })),
    }),
    typography: z.object({
      heading_family: z.string(),
      body_family: z.string(),
      mono_family: z.string(),
      scale: z.array(z.object({
        role: z.enum(["display", "h1", "h2", "h3", "h4", "body_lg", "body", "small", "caption", "button"]),
        size: z.number(),
        weight: z.number().int(),
        line_height: z.number().describe("Unitless ratio"),
      })),
    }),
    space: z.object({
      base_unit: z.number().int(),
      scale: z.array(z.number().int()).describe("Index i is token 'space.i'"),
    }),
    radius: z.object({ sm: z.number(), md: z.number(), lg: z.number(), pill_used: z.boolean() }),
    elevation: z.array(z.object({ level: z.number().int(), y: z.number(), blur: z.number(), color: z.string() }))
      .describe("Shadows as numbers so every platform can render them"),
    color_scheme: z.enum(["light", "dark"]),
    motion: z.object({
      fast_ms: z.number().int(),
      normal_ms: z.number().int(),
      slow_ms: z.number().int(),
      easing: z.string().describe("Main easing, 'cubic-bezier(...)' or keyword"),
      intensity: z.enum(["none", "subtle", "moderate", "expressive"]),
      respects_reduced_motion: z.boolean(),
    }),
  }),
  screens: z.array(UiScreen).describe("One crawled URL = one screen. Flows add more screens later."),
  notes_for_generators: z.array(z.string()).describe("Platform-neutral hints; prefix target-specific ones with 'web:' or 'mobile:'"),
});
