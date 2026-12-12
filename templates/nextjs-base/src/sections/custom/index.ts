// AI generator output goes here: bespoke section components for a specific site.
// Key format: "<role>.<variant>" (picked when a section has that role + variant)
// or "<role>" (replaces the base component for that role on this site).
//
//   import HeroSearch from "./hero-search";
//   export const customSections = { "hero.search": HeroSearch };
//
// Rules for generated components: props are SectionProps; wrap output in
// <SectionShell section={section}>; use only token-driven classes (bg-primary,
// text-muted-foreground, type-h2, rounded-lg, shadow-1, var(--space-N)); read text
// from section.content, never hard-code copy.
import type { SectionComponent } from "../types";

export const customSections: Record<string, SectionComponent> = {};
