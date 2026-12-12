import type { ComponentType } from "react";
import type { Section, Site } from "@/core/site";

export interface SectionProps {
  section: Section;
  site: Site;
}

/** Every section component, base, custom or plugin, has this signature. */
export type SectionComponent = ComponentType<SectionProps>;
