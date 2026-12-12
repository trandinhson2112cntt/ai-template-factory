// UI IR (intermediate representation): the JSON contract Claude returns.
// It is deliberately PLATFORM-NEUTRAL: nothing here is Next.js, Tailwind, CSS or shadcn.
// Code generators (Next.js today; React Native / Flutter / SwiftUI later) are pluggable
// targets that read this IR. Roadmap step 2 ("chốt JSON schema") refines it.
//
// Units: all sizes are logical pixels at 1x (= CSS px = iOS pt = Android dp).
// Layout is described per size class (compact = phone, regular = tablet, wide = desktop)
// so a mobile target can pick "compact" without re-analysing.
import { z } from "zod";

export const IR_VERSION = "0.1";

const Hex = z.string().describe("Hex colour like #0f172a");
const TokenRef = z.string().describe("Name of a design token, e.g. 'color.surface', 'space.6', 'radius.md'");

const SectionRole = z.enum([
  "navigation", "hero", "logo_cloud", "features", "steps", "stats", "testimonials",
  "pricing", "faq", "call_to_action", "gallery", "content_list", "team", "contact",
  "newsletter", "product_grid", "rich_content", "form", "footer", "other",
]);

// Generic UI primitives every target can map: web -> shadcn/html, iOS -> SwiftUI,
// Android -> Compose, Flutter -> widgets.
const Primitive = z.enum([
  "text", "heading", "button", "link", "icon", "image", "video", "avatar", "badge",
  "card", "list", "grid", "carousel", "tabs", "accordion", "input", "select", "checkbox",
  "switch", "form", "table", "code_block", "divider", "navigation_bar", "tab_bar", "menu",
  "modal", "toast", "progress", "rating", "map", "custom",
]);

const Layout = z.object({
  direction: z.enum(["vertical", "horizontal"]).describe("Main stacking direction at wide size"),
  columns: z.object({
    compact: z.number().int(),
    regular: z.number().int(),
    wide: z.number().int(),
  }).describe("Columns of the main grid per size class; infer compact/regular from the design if not visible"),
  alignment: z.enum(["start", "center", "split", "mixed"]),
  width: z.enum(["full_bleed", "contained", "narrow"]),
  background: z.object({
    kind: z.enum(["none", "color", "gradient", "image", "pattern"]),
    token: TokenRef.describe("Color token, or empty string"),
    description: z.string(),
  }),
  padding_y: TokenRef,
  gap: TokenRef,
  description: z.string().describe("How the section is arranged, in plain words"),
});

const Node = z.object({
  primitive: Primitive,
  role: z.string().describe("Semantic role, e.g. 'primary_action', 'feature_card', 'section_title'"),
  count: z.number().int().describe("How many repeat"),
  variant: z.string().describe("e.g. 'filled', 'outline', 'ghost', 'elevated'; empty if default"),
  style_tokens: z.array(TokenRef),
  notes: z.string(),
});

const Slot = z.object({
  name: z.string(),
  kind: z.enum(["text", "rich_text", "image", "icon", "link", "list", "number", "logo", "video", "form", "price", "date"]),
  placeholder: z.string().describe("Generic placeholder in the page language, never copied text"),
});

const Section = z.object({
  index: z.number().int(),
  role: SectionRole,
  name: z.string().describe("Short human name, e.g. 'Hero with product screenshot'"),
  purpose: z.string(),
  layout: Layout,
  nodes: z.array(Node),
  content_slots: z.array(Slot),
  interactions: z.array(z.string()).describe("Behaviour, e.g. 'accordion expands one item', 'sticky on scroll'"),
  confidence: z.number().describe("0..1"),
  notes: z.string(),
});

export const AnalysisSchema = z.object({
  app: z.object({
    kind: z.enum(["landing", "saas_marketing", "docs", "dashboard", "ecommerce", "blog", "portfolio", "other"]),
    summary: z.string(),
    language: z.string(),
    style_keywords: z.array(z.string()),
  }),
  design_tokens: z.object({
    color: z.object({
      background: Hex,
      surface: Hex,
      text: Hex,
      text_muted: Hex,
      primary: Hex,
      on_primary: Hex,
      accent: Hex,
      border: Hex,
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
    elevation: z.array(z.object({
      level: z.number().int(),
      y: z.number(), blur: z.number(), color: z.string(),
    })).describe("Shadows as numbers so every platform can render them"),
    color_scheme: z.enum(["light", "dark"]),
  }),
  screens: z.array(z.object({
    id: z.string(),
    name: z.string(),
    kind: z.enum(["marketing_page", "list", "detail", "form", "dashboard", "auth", "settings", "checkout", "other"]),
    sections: z.array(Section),
  })).describe("One crawled URL = one screen. Flows add more screens later."),
  notes_for_generators: z.array(z.string()).describe("Platform-neutral hints; prefix target-specific ones with 'web:' or 'mobile:'"),
});
