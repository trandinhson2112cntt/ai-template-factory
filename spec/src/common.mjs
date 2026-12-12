// Shared building blocks for every spec. Everything is platform-neutral:
// sizes are logical px at 1x (= CSS px = iOS pt = Android dp), no CSS/HTML/framework terms.
//
// Optional values are `nullable` (key present, value null) instead of omitted, so the same
// schemas can be used as Claude structured-output formats, which want every key required.
import { z } from "zod";

export const SPEC_VERSION = "0.2";

/** snake_case identifier used for cross references (screen ids, entity ids...). */
export const Id = z.string().regex(/^[a-z][a-z0-9_]*$/, "snake_case id").describe("snake_case id, unique within its list");

export const Hex = z.string().regex(/^#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/, "hex colour").describe("Hex colour #rrggbb or #rrggbbaa");

/**
 * Token reference. Namespaces:
 *   color.<role or palette name>   type.<role>   space.<index>   radius.<key>
 *   elevation.<level>               motion.<key>  breakpoint.<size class>
 */
export const TOKEN_NAMESPACES = ["color", "type", "space", "radius", "elevation", "motion", "breakpoint"];
export const TokenRef = z
  .string()
  .regex(/^(color|type|space|radius|elevation|motion|breakpoint)\.[a-z0-9_]+$/, "token ref like color.surface")
  .describe("Token reference, e.g. 'color.surface', 'type.h1', 'space.4', 'radius.md'");

export const SizeClass = z.enum(["compact", "regular", "wide"]).describe("compact = phone, regular = tablet, wide = desktop");
export const PerSizeClass = (t) => z.object({ compact: t, regular: t, wide: t });

export const Platform = z.enum(["web", "ios", "android"]);

/** Where a piece of a spec came from: one of the reference sources, optionally one section of one screen. */
export const SourceRef = z.object({
  source_id: Id,
  screen_id: Id.nullable(),
  section_index: z.number().int().nullable(),
  note: z.string().nullable(),
});

export const Source = z.object({
  id: Id,
  url: z.string(),
  platform: Platform,
  roles: z.array(z.enum(["style", "flow", "feature"])).describe("What the user wants to take from this reference"),
  note: z.string().nullable().describe("User's own words about what to take from it"),
  captured_at: z.string().nullable(),
});

/** The UI primitives every generator must be able to map (web, SwiftUI, Compose, Flutter...). */
export const Primitive = z.enum([
  "text", "heading", "button", "link", "icon", "image", "video", "avatar", "badge",
  "card", "list", "grid", "carousel", "tabs", "accordion", "input", "textarea", "select",
  "checkbox", "radio", "switch", "slider", "date_picker", "form", "table", "code_block",
  "divider", "navigation_bar", "tab_bar", "sidebar", "menu", "breadcrumb", "pagination",
  "modal", "sheet", "toast", "tooltip", "progress", "skeleton", "rating", "map", "chart", "custom",
]);
