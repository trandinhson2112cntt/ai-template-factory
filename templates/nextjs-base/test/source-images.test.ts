// Source-page photos placed into media slots from layout facts (src/core/fidelity.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { attachSourceImages } from "../src/core/fidelity.ts";
import { styleAttrs } from "../src/core/styles.ts";
import { Site } from "../src/core/site.ts";
import type { LayoutFacts } from "../src/core/ir.ts";
import type { Section } from "../src/core/site.ts";

const facts = (over: Partial<LayoutFacts>): LayoutFacts => ({
  index: 1, y: 0, h: 800, background: null, text_color: null, cover: null, largest_text: null,
  texts: [], buttons: [], media: [], inputs: [], group: null,
  counts: { texts: 0, links: 0, dropdowns: 0, buttons: 0, filled_buttons: 0, media: 0, inputs: 0, cards: 0 },
  ...over,
});
const section = (role: Section["role"], content: Section["content"]): Section => ({
  id: "s1", role, content,
  layout: { direction: "vertical", columns: { compact: 1, regular: 2, wide: 3 }, alignment: "center", width: "contained", background: { kind: "none", token: "" }, padding_y: "space.6", gap: "space.4" },
});
const img = (x: number, y: number, w: number, h: number, src?: string, extra = {}) => ({ x, y, w, h, kind: "image" as const, radius: 0, nav: false, src, ...extra });

test("cover video without a file URL uses its poster as a photo", () => {
  const s = section("hero", { title: "T", background: { alt: "bg" } });
  attachSourceImages(s, facts({ cover: { x: 0, y: 0, w: 1440, h: 800, kind: "video", src: "blob:https://x/1", poster: "https://cdn.example/poster.jpg" } }));
  assert.equal(s.content.background?.src, "https://cdn.example/poster.jpg");
  assert.equal(s.content.background?.kind, "image");
  assert.equal(s.content.background?.origin, "source");
});

test("card photos go to their items, the biggest other photo to content.media", () => {
  const s = section("features", { media: { alt: "main" }, items: [{ title: "A" }, { title: "B", media: { alt: "b" } }] });
  const group = { x: 0, y: 400, w: 1200, h: 300, items: [{ x: 0, y: 400, w: 580, h: 300 }, { x: 620, y: 400, w: 580, h: 300 }], item_bg: null, item_radius: 0, item_blur: false };
  attachSourceImages(s, facts({
    group,
    media: [img(10, 410, 500, 200, "https://c/a.jpg"), img(630, 410, 500, 200, "https://c/b.jpg"), img(100, 20, 900, 300, "https://c/main.jpg"), img(5, 5, 40, 40, undefined, { kind: "logo" })],
  }));
  assert.equal(s.content.items![0].media?.src, "https://c/a.jpg");
  assert.equal(s.content.items![0].media?.aspect, "500/200");
  assert.equal(s.content.items![1].media?.src, "https://c/b.jpg");
  assert.equal(s.content.media?.src, "https://c/main.jpg");
});

test("navigation and logo rows never get source photos; user photos are kept", () => {
  const nav = section("navigation", { brand: { name: "X", logo: { alt: "l" } } });
  attachSourceImages(nav, facts({ media: [img(0, 0, 100, 40, "https://c/logo.png")] }));
  assert.equal(nav.content.brand?.logo?.src, undefined);
  const s = section("rich_content", { media: { alt: "m", src: "https://mine/1.jpg", origin: "user" } });
  attachSourceImages(s, facts({ media: [img(0, 0, 800, 500, "https://c/x.jpg")] }));
  assert.equal(s.content.media?.src, "https://mine/1.jpg");
});

test("styles: variant attributes, presence attributes only for values set, schema accepts them", () => {
  const { attrs, vars } = styleAttrs({ card: { variant: "glass", radius: 24 }, button: { variant: "pill" }, items: { layout: "carousel", per_view: 2 } });
  assert.equal(attrs["data-st-card"], "glass");
  assert.equal(vars["--st-card-r"], "24px");
  assert.equal(attrs["data-st-card-r"], "");
  assert.equal(attrs["data-st-card-bw"], undefined);
  assert.equal(attrs["data-st-items"], "carousel");
  assert.equal(vars["--st-per-view"], "2");
  const site = {
    version: "0.1", meta: { name: "n", language: "en", description: "", image_topic: "tea" }, plugins: [],
    screens: [{ id: "h", path: "/", title: "H", sections: [{ ...section("gallery", { items: [{ media: { alt: "a", src: "https://x/1.jpg", origin: "stock", credit: "c", query: "tea" } }] }), style: { image: { variant: "polaroid", shadow: "lg" }, items: { layout: "carousel" } } }] }],
  };
  assert.equal(Site.safeParse(site).success, true);
  const bad = structuredClone(site);
  (bad.screens[0].sections[0].style.image as { variant: string }).variant = "nope";
  assert.equal(Site.safeParse(bad).success, false);
});
