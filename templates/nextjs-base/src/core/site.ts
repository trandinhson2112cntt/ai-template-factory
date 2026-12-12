// Site content model: the fixed contract between the AI generator and this
// template. The generator (or scripts/apply-ir.ts) writes src/content/site.json in
// this shape; section components only ever read this shape, never raw IR.
// Platform-neutral (no React/Next), so a mobile target can render the same file.
import { z } from "zod";
import { SECTION_ROLES } from "./ir.ts";

export const SITE_VERSION = "0.1";

export const Link = z.object({
  label: z.string(),
  href: z.string(),
  variant: z.enum(["primary", "secondary", "outline", "ghost", "link"]).optional(),
  icon: z.string().optional().describe("lucide icon name in kebab-case, e.g. 'arrow-right'"),
});

export const Media = z.object({
  src: z.string().optional().describe("Image URL or /public path; omit to render a neutral placeholder"),
  alt: z.string(),
  aspect: z.string().optional().describe("CSS aspect ratio, e.g. '16/9'"),
});

export const Field = z.object({
  name: z.string(),
  label: z.string(),
  type: z.enum(["text", "email", "password", "tel", "number", "textarea", "select", "checkbox", "search"]),
  placeholder: z.string().optional(),
  options: z.array(z.string()).optional(),
  required: z.boolean().optional(),
});

/** One repeated thing inside a section: feature card, stat, plan, testimonial, list row, link group... */
export const Item = z.object({
  title: z.string().optional(),
  description: z.string().optional(),
  eyebrow: z.string().optional(),
  value: z.string().optional().describe("Big number for stats, or a trailing meta value in lists"),
  label: z.string().optional(),
  icon: z.string().optional(),
  media: Media.optional(),
  href: z.string().optional(),
  quote: z.string().optional(),
  author: z.string().optional(),
  price: z.string().optional(),
  period: z.string().optional(),
  features: z.array(z.string()).optional(),
  cta: Link.optional(),
  highlighted: z.boolean().optional(),
  links: z.array(Link).optional().describe("Footer link groups, nav dropdowns"),
});

export const SectionContent = z.object({
  brand: z.object({ name: z.string(), logo: Media.optional() }).optional(),
  eyebrow: z.string().optional(),
  title: z.string().optional(),
  subtitle: z.string().optional(),
  body: z.string().optional().describe("Plain text; blank lines separate paragraphs"),
  media: Media.optional(),
  actions: z.array(Link).optional(),
  links: z.array(Link).optional(),
  items: z.array(Item).optional(),
  fields: z.array(Field).optional(),
  legal: z.string().optional(),
});

export const Layout = z.object({
  direction: z.enum(["vertical", "horizontal"]),
  columns: z.object({ compact: z.number().int().min(1), regular: z.number().int().min(1), wide: z.number().int().min(1) }),
  alignment: z.enum(["start", "center", "split", "mixed"]),
  width: z.enum(["full_bleed", "contained", "narrow"]),
  background: z.object({
    kind: z.enum(["none", "color", "gradient", "image", "pattern"]),
    token: z.string(),
    description: z.string().optional(),
  }),
  padding_y: z.string().describe("Space token, e.g. 'space.6'"),
  gap: z.string().describe("Space token, e.g. 'space.4'"),
});

/** Motion for a section. Platform-neutral: web renders it with CSS, mobile with Reanimated/Animated. */
export const ENTRANCES = ["none", "fade", "fade_up", "fade_down", "fade_left", "fade_right", "scale", "blur"] as const;
export const HOVERS = ["none", "lift", "scale", "glow"] as const;
export const LOOPS = ["none", "float", "pulse", "marquee"] as const;
export const Motion = z.object({
  entrance: z.enum(ENTRANCES).describe("How the section's children appear when scrolled into view (or on load for the first screen)"),
  duration_ms: z.number().int().min(0).max(3000),
  stagger_ms: z.number().int().min(0).max(1000).describe("Delay between repeated children"),
  hover: z.enum(HOVERS).describe("Hover effect on cards and buttons inside the section"),
  loop: z.enum(LOOPS).describe("Continuous motion on the section's media / logo row"),
});

export const Section = z.object({
  id: z.string(),
  role: z.enum(SECTION_ROLES),
  variant: z.string().optional().describe("Picks a registered variant: custom section key '<role>.<variant>'"),
  layout: Layout,
  content: SectionContent,
  motion: Motion.optional(),
  source: z.object({ screen: z.string(), index: z.number().int(), confidence: z.number() }).optional(),
});

export const Screen = z.object({
  id: z.string(),
  path: z.string().regex(/^\/[a-z0-9\-/]*$/),
  title: z.string(),
  description: z.string().optional(),
  sections: z.array(Section),
});

export const Site = z.object({
  version: z.literal(SITE_VERSION),
  meta: z.object({
    name: z.string(),
    language: z.string(),
    description: z.string(),
    source_url: z.string().optional(),
  }),
  screens: z.array(Screen).min(1),
  plugins: z.array(z.string()).describe("Enabled plugin ids, see src/plugins"),
});

export type Link = z.infer<typeof Link>;
export type Media = z.infer<typeof Media>;
export type Field = z.infer<typeof Field>;
export type Item = z.infer<typeof Item>;
export type SectionContent = z.infer<typeof SectionContent>;
export type Layout = z.infer<typeof Layout>;
export type Section = z.infer<typeof Section>;
export type Motion = z.infer<typeof Motion>;
export type Screen = z.infer<typeof Screen>;
export type Site = z.infer<typeof Site>;
