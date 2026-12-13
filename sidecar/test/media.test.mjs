// Stock / source photo filling (sidecar/media.mjs), against a fake Openverse.
import { test } from "node:test";
import assert from "node:assert/strict";
import { fillMedia, loremFlickr, mediaSlots, stockPhoto } from "../media.mjs";

const site = () => ({
  version: "0.1",
  meta: { name: "Demo", language: "en", description: "" },
  plugins: [],
  screens: [{ id: "home", path: "/", title: "Home", sections: [
    { id: "nav", role: "navigation", layout: {}, content: { brand: { name: "X", logo: { alt: "logo" } } } },
    { id: "hero", role: "hero", layout: {}, content: { title: "Hi", background: { alt: "bg", tones: ["#000000"] } } },
    { id: "feat", role: "features", layout: {}, content: { items: [
      { title: "A", media: { alt: "a", aspect: "4/3", query: "coffee beans" } },
      { title: "B", media: { alt: "b", src: "https://example.com/mine.jpg" } },
      { title: "C", media: { alt: "c", src: "https://src.example/c.jpg", origin: "source" } },
    ] } },
  ] }],
});

function fakeFetch(calls) {
  return async (url) => {
    calls.push(url);
    const q = new URL(url).searchParams.get("q");
    return { ok: true, json: async () => ({ results: [1, 2, 3].map((n) => ({ url: `https://img.example/${q.replace(/ /g, "-")}-${n}.jpg`, width: 1600, height: 1000, title: `T${n}`, creator: "me", license: "by" })) }) };
  };
}

test("slots skip navigation and logos; keywords come from slot, topic, role", () => {
  const s = site();
  s.meta.image_topic = "yoga";
  const slots = mediaSlots(s);
  assert.deepEqual(slots.map((x) => x.key), ["background", "items.0.media", "items.1.media", "items.2.media"]);
  assert.equal(slots[0].query, "yoga");
  assert.equal(slots[1].query, "coffee beans");
});

test("auto fills only empty slots, keeps user and source photos", async () => {
  const calls = [];
  const r = await fillMedia({ site: site(), mode: "auto", fetchImpl: fakeFetch(calls) });
  const sec = r.site.screens[0].sections;
  assert.match(sec[1].content.background.src, /^https:\/\/img\.example\/people-lifestyle-1\.jpg$/);
  assert.equal(sec[1].content.background.origin, "stock");
  assert.equal(sec[2].content.items[0].media.src, "https://img.example/coffee-beans-1.jpg");
  assert.equal(sec[2].content.items[1].media.src, "https://example.com/mine.jpg");
  assert.equal(sec[2].content.items[2].media.src, "https://src.example/c.jpg");
  assert.equal(r.filled, 2);
  assert.equal(sec[0].content.brand.logo.src, undefined);
});

test("stock replaces source photos but never the user's; clear goes back to placeholders", async () => {
  const r = await fillMedia({ site: site(), mode: "stock", fetchImpl: fakeFetch([]) });
  const items = r.site.screens[0].sections[2].content.items;
  assert.equal(items[1].media.src, "https://example.com/mine.jpg");
  assert.equal(items[2].media.origin, "stock");
  const c = await fillMedia({ site: r.site, mode: "clear" });
  const it2 = c.site.screens[0].sections[2].content.items;
  assert.equal(it2[0].media.src, undefined);
  assert.equal(it2[1].media.src, "https://example.com/mine.jpg");
  assert.equal(c.site.screens[0].sections[1].content.background.tones[0], "#000000");
});

test("same keywords get different photos; offline falls back to a LoremFlickr URL", async () => {
  const s = site();
  s.screens[0].sections[2].content.items.forEach((it) => { delete it.media.src; delete it.media.origin; it.media.query = "tea"; });
  const r = await fillMedia({ site: s, mode: "auto", fetchImpl: fakeFetch([]) });
  const srcs = r.site.screens[0].sections[2].content.items.map((it) => it.media.src);
  assert.equal(new Set(srcs).size, 3);
  const off = await stockPhoto({ query: "Green tea!", seed: 2, aspect: "4/3", offline: true });
  assert.equal(off.provider, "loremflickr");
  assert.match(off.src, /^https:\/\/loremflickr\.com\/1600\/1200\/green,tea\?lock=\d+$/);
  assert.equal(loremFlickr("", 0, "1/1").startsWith("https://loremflickr.com/1600/1600/nature"), true);
  const failing = await stockPhoto({ query: "x y", fetchImpl: async () => ({ ok: false, status: 429 }) });
  assert.equal(failing.provider, "loremflickr");
});
