import { Site } from "@/core/site";
import raw from "./site.json";

// Validated once at build time: a broken site.json fails `next build` with a clear message.
export const site = Site.parse(raw);

export function screenByPath(path: string) {
  return site.screens.find((s) => s.path === path);
}
