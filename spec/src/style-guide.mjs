// Style Guide: the visual system of the template. Built from the "style" references
// (measured tokens + UI IR) and edited by the user before code generation.
// Every value a generator needs to theme web, iOS, Android or Flutter lives here.
import { z } from "zod";
import { Hex, Primitive, SourceRef, TokenRef } from "./common.mjs";

/** A colour for light and (optionally) dark scheme. */
const SchemeColor = z.object({ light: Hex, dark: Hex.nullable() });

export const COLOR_ROLES = [
  "background", "surface", "surface_alt", "text", "text_muted",
  "primary", "on_primary", "secondary", "on_secondary", "accent", "on_accent",
  "border", "focus_ring", "success", "warning", "danger", "info",
];

export const TYPE_ROLES = ["display", "h1", "h2", "h3", "h4", "body_lg", "body", "small", "caption", "button", "label", "code"];

const FontFamily = z.object({
  name: z.string().describe("Family name as designed, e.g. 'Inter'"),
  fallbacks: z.array(z.string()).describe("Generic fallbacks, e.g. ['system-ui', 'sans-serif']"),
  source: z.enum(["google_fonts", "system", "custom", "unknown"]),
  license_note: z.string().nullable(),
});

const ComponentSpec = z.object({
  primitive: Primitive,
  variants: z.array(z.object({
    name: z.string().describe("e.g. 'filled', 'outline', 'ghost', 'elevated'"),
    usage: z.string().describe("When to use it"),
    background: TokenRef.nullable(),
    foreground: TokenRef.nullable(),
    border: TokenRef.nullable(),
    radius: TokenRef.nullable(),
    elevation: TokenRef.nullable(),
    text_style: TokenRef.nullable(),
  })),
  sizes: z.array(z.object({
    name: z.enum(["xs", "sm", "md", "lg", "xl"]),
    height: z.number().nullable().describe("Logical px; null if content-driven"),
    padding_x: TokenRef.nullable(),
    text_style: TokenRef.nullable(),
  })),
  states: z.array(z.enum(["hover", "pressed", "focused", "disabled", "loading", "selected", "error"])),
  notes: z.string().nullable(),
});

export const StyleGuide = z.object({
  name: z.string(),
  summary: z.string().describe("Two or three sentences a designer would agree with"),
  style_keywords: z.array(z.string()),

  color_scheme: z.object({
    default: z.enum(["light", "dark"]),
    supports_dark: z.boolean().describe("If true, every role must have a dark value"),
  }),
  color: z.object({
    roles: z.object(Object.fromEntries(COLOR_ROLES.map((r) => [r, SchemeColor]))).describe("Token: color.<role>"),
    palette: z.array(z.object({ name: z.string().regex(/^[a-z0-9_]+$/), light: Hex, dark: Hex.nullable() }))
      .describe("Extra named colours. Token: color.<name>"),
    gradients: z.array(z.object({
      name: z.string(),
      angle_deg: z.number(),
      stops: z.array(z.object({ color: TokenRef, at: z.number().describe("0..1") })),
    })),
  }),

  typography: z.object({
    families: z.object({ heading: FontFamily, body: FontFamily, mono: FontFamily }),
    scale: z.array(z.object({
      role: z.enum(TYPE_ROLES),
      family: z.enum(["heading", "body", "mono"]),
      size: z.number(),
      weight: z.number().int(),
      line_height: z.number().describe("Unitless ratio"),
      letter_spacing: z.number().describe("Logical px, 0 if default"),
      case: z.enum(["none", "upper", "title"]),
    })).describe("Token: type.<role>"),
  }),

  space: z.object({
    base_unit: z.number().int(),
    scale: z.array(z.number()).describe("Index i is token space.<i>; index 0 should be 0"),
  }),
  radius: z.object({
    none: z.number(), sm: z.number(), md: z.number(), lg: z.number(), xl: z.number(),
    pill: z.number().describe("Use 9999"),
  }).describe("Token: radius.<key>"),
  elevation: z.array(z.object({
    level: z.number().int().describe("Token: elevation.<level>; 0 = flat"),
    y: z.number(), blur: z.number(), spread: z.number(), color: z.string().describe("rgba() or #rrggbbaa"),
  })),
  motion: z.object({
    fast_ms: z.number().int(),
    normal_ms: z.number().int(),
    slow_ms: z.number().int(),
    easing: z.enum(["standard", "emphasized", "linear", "spring"]),
    notes: z.string().nullable(),
  }).describe("Token: motion.fast | motion.normal | motion.slow"),

  layout: z.object({
    breakpoints: z.object({
      compact_max: z.number().int().describe("Width below which the compact (phone) layout applies, e.g. 640"),
      regular_max: z.number().int().describe("Width below which the regular (tablet) layout applies, e.g. 1024"),
    }).describe("Token: breakpoint.compact | breakpoint.regular"),
    max_content_width: z.number().int(),
    grid_columns: z.object({ compact: z.number().int(), regular: z.number().int(), wide: z.number().int() }),
    gutter: TokenRef,
    section_spacing: TokenRef,
  }),

  components: z.array(ComponentSpec).describe("Variants the generators must provide; UI IR nodes reference them by variant name"),

  iconography: z.object({
    style: z.enum(["outline", "filled", "duotone", "mixed", "none"]),
    stroke_width: z.number().nullable(),
    corner_style: z.enum(["sharp", "rounded"]),
    suggested_set: z.string().nullable().describe("A free icon set with the same feel, e.g. 'lucide'"),
  }),
  imagery: z.object({
    kinds: z.array(z.enum(["photo", "illustration", "3d", "screenshot", "abstract", "none"])),
    aspect_ratios: z.array(z.string()).describe("e.g. '16:9', '1:1'"),
    treatment: z.string().describe("e.g. 'rounded corners with soft shadow'"),
  }),
  voice: z.object({
    tone: z.array(z.string()),
    heading_case: z.enum(["sentence", "title", "upper"]),
    button_case: z.enum(["sentence", "title", "upper"]),
  }),
  accessibility: z.object({
    target: z.enum(["AA", "AAA"]),
    min_touch_target: z.number().int().describe("Logical px, 44 recommended"),
    notes: z.array(z.string()),
  }),

  sources: z.array(SourceRef),
});
