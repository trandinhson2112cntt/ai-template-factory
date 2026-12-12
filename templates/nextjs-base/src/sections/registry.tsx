// Role -> component. Lookup order for a section with role R and variant V:
//   1. custom "R.V"   2. plugin "R.V"   3. custom "R"   4. plugin "R"   5. base R   6. Generic
// so generators and plugins can add variants or replace a role without touching base code.
import type { SectionRole } from "@/core/ir";
import type { Section } from "@/core/site";
import { enabledPlugins } from "@/plugins";
import { customSections } from "./custom";
import Footer from "./footer";
import { ContentList, Features, Gallery, LogoCloud, ProductGrid, Steps, Team, Testimonials } from "./grids";
import Hero from "./hero";
import { Banner, CallToAction, Faq, FormSection, Generic, Newsletter, Pricing, RichContent, Stats } from "./misc";
import Navigation from "./navigation";
import type { SectionComponent } from "./types";

export const baseSections: Record<SectionRole, SectionComponent> = {
  navigation: Navigation,
  hero: Hero,
  logo_cloud: LogoCloud,
  features: Features,
  steps: Steps,
  stats: Stats,
  testimonials: Testimonials,
  pricing: Pricing,
  faq: Faq,
  call_to_action: CallToAction,
  gallery: Gallery,
  content_list: ContentList,
  team: Team,
  contact: FormSection,
  newsletter: Newsletter,
  product_grid: ProductGrid,
  rich_content: RichContent,
  form: FormSection,
  footer: Footer,
  other: Generic,
  // UI IR 0.2 app-like roles: usable placeholders until a plugin replaces them
  // (product_detail / cart -> Cart plugin, auth -> Auth, dashboard_widgets / data_table -> Admin).
  product_detail: RichContent,
  cart: Generic,
  auth: FormSection,
  dashboard_widgets: Stats,
  data_table: ContentList,
  settings: FormSection,
  empty_state: CallToAction,
};

export const baseVariants: Record<string, SectionComponent> = { banner: Banner };

export function resolveSection(section: Pick<Section, "role" | "variant">, plugins: string[]): SectionComponent {
  const fromPlugins = Object.assign({}, ...enabledPlugins(plugins).map((p) => p.sections ?? {})) as Record<string, SectionComponent>;
  const keys = section.variant ? [`${section.role}.${section.variant}`] : [];
  for (const k of keys) {
    if (customSections[k]) return customSections[k];
    if (fromPlugins[k]) return fromPlugins[k];
  }
  // Base variants any role can take (set by layout fidelity, e.g. a thin announcement bar).
  if (section.variant && baseVariants[section.variant] && !customSections[section.role] && !fromPlugins[section.role]) return baseVariants[section.variant];
  return customSections[section.role] ?? fromPlugins[section.role] ?? baseSections[section.role] ?? Generic;
}
