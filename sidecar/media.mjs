// Real photos for the generated page's media slots, for DEMO use (the user replaces them before
// publishing; licences are not checked here).
//
// Slots: section.content.background, section.content.media, section.content.items[].media.
// Sources, in order:
//   1. the source page's own photos, placed by layout facts at generation time (origin "source",
//      see templates/nextjs-base/src/core/fidelity.ts attachSourceImages)
//   2. a stock photo search by English keywords (origin "stock"): Openverse (CC-licensed images,
//      no key needed), falling back to a LoremFlickr URL (no request needed at all)
//   3. otherwise the template's neutral placeholder
// Photos the user set themselves (origin "user", or a src without origin) are never replaced.
import path from "node:path";
import { pathToFileURL } from "node:url";
import { existsSync } from "node:fs";
import fs from "node:fs/promises";

const OPENVERSE = "https://api.openverse.org/v1/images/";
const SKIP_ROLES = new Set(["navigation", "logo_cloud"]);

/** Keywords per role when neither the slot nor the site has any. */
const ROLE_QUERY = {
  hero: "people lifestyle",
  features: "workspace",
  steps: "teamwork",
  testimonials: "portrait smiling person",
  team: "portrait professional",
  gallery: "landscape",
  product_grid: "product still life",
  rich_content: "team meeting office",
  call_to_action: "city skyline",
  pricing: "office desk",
  stats: "office",
  contact: "office building",
  content_list: "news",
};

const ASPECT_SIZE = (aspect) => {
  const [a, b] = String(aspect || "16/10").split("/").map(Number);
  const r = a > 0 && b > 0 ? a / b : 1.6;
  return r >= 1 ? [1600, Math.round(1600 / r)] : [Math.round(1200 * r), 1200];
};

function hash(s) {
  let h = 2166136261;
  for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return h >>> 0;
}

const words = (q) => String(q || "").toLowerCase().replace(/[^a-z0-9\s,-]/g, " ").split(/[\s,]+/).filter((w) => w.length > 1).slice(0, 4);

/** LoremFlickr: a URL that redirects to a CC photo tagged with the keywords; lock keeps it stable. */
export function loremFlickr(query, seed, aspect) {
  const [w, h] = ASPECT_SIZE(aspect);
  const tags = words(query).join(",") || "nature";
  return `https://loremflickr.com/${w}/${h}/${encodeURIComponent(tags).replace(/%2C/g, ",")}?lock=${(hash(tags) + seed) % 100000}`;
}

const cache = new Map(); // query -> Promise<results[]>

async function openverse(query, fetchImpl) {
  const key = words(query).join(" ");
  if (!key) return [];
  if (!cache.has(key)) {
    const url = `${OPENVERSE}?q=${encodeURIComponent(key)}&page_size=20&mature=false`;
    cache.set(key, (async () => {
      const r = await fetchImpl(url, { headers: { accept: "application/json", "user-agent": "ai-template-studio" }, signal: AbortSignal.timeout(8000) });
      if (!r.ok) throw new Error(`openverse ${r.status}`);
      const j = await r.json();
      return (j.results ?? []).filter((x) => x.url && /^https:/.test(x.url) && (x.width ?? 1000) >= 600);
    })().catch((e) => { cache.delete(key); throw e; }));
  }
  return cache.get(key);
}

/** One stock photo for a query. seed picks another result ("another photo" in the editor). */
export async function stockPhoto({ query, seed = 0, aspect, fetchImpl = fetch, offline = false }) {
  if (!offline) {
    try {
      const results = await openverse(query, fetchImpl);
      if (results.length) {
        // Prefer results with roughly the slot's shape.
        const [w, h] = ASPECT_SIZE(aspect);
        const want = w / h;
        const shaped = results.filter((x) => !x.width || !x.height || Math.abs(Math.log(x.width / x.height / want)) < 0.5);
        const list = shaped.length >= 3 ? shaped : results;
        const x = list[seed % list.length];
        return { src: x.url, provider: "openverse", credit: [x.title, x.creator, x.license && `CC ${String(x.license).toUpperCase()}`].filter(Boolean).join(" · ") };
      }
    } catch { /* rate limit / offline: fall through */ }
  }
  return { src: loremFlickr(query, seed, aspect), provider: "loremflickr" };
}

/** Every media slot of a site, with what a stock search would use as keywords. */
export function mediaSlots(site) {
  const topic = site.meta?.image_topic;
  const out = [];
  for (const sc of site.screens ?? []) {
    for (const s of sc.sections ?? []) {
      if (SKIP_ROLES.has(s.role)) continue;
      const c = s.content ?? {};
      // Slot keywords, else the section's, else the site topic, else a default for the role.
      const base = c.media?.query || c.background?.query || topic || ROLE_QUERY[s.role] || "abstract";
      const q = (m) => m.query || base;
      if (c.background) out.push({ section: s, key: "background", media: c.background, query: q(c.background), set: (m) => (c.background = m) });
      if (c.media) out.push({ section: s, key: "media", media: c.media, query: q(c.media), set: (m) => (c.media = m) });
      (c.items ?? []).forEach((it, i) => {
        if (it.media) out.push({ section: s, key: `items.${i}.media`, media: it.media, query: q(it.media), set: (m) => (it.media = m) });
      });
    }
  }
  return out;
}

const userOwned = (m) => !!m.src && (m.origin === "user" || !m.origin);

/** Source-page photos again from the IR's layout facts (uses the template's own fidelity code). */
async function sourceImages(site, ir, runtimeDir) {
  const facts = ir?.source?.layout?.sections ?? [];
  if (!facts.length || !runtimeDir) return 0;
  const file = path.join(runtimeDir, "src/core/fidelity.ts");
  if (!existsSync(file)) return 0;
  const { attachSourceImages } = await import(pathToFileURL(file).href);
  const byIndex = new Map(facts.map((f) => [f.index, f]));
  let n = 0;
  for (const s of site.screens?.[0]?.sections ?? []) {
    const f = s.source ? byIndex.get(s.source.index) : undefined;
    if (!f) continue;
    const before = JSON.stringify(s.content);
    attachSourceImages(s, f);
    if (JSON.stringify(s.content) !== before) n++;
  }
  return n;
}

/**
 * mode:
 *   "auto"   fill empty slots with stock photos (default after generation)
 *   "stock"  replace every non-user photo with a stock photo
 *   "source" put the source page's photos back where layout facts have them, then "auto"
 *   "refresh" new stock photos for stock slots (e.g. after the AI rewrote the copy and keywords), then "auto"
 *   "clear"  remove every non-user photo (back to placeholders)
 */
export async function fillMedia({ site, ir, runtimeDir, mode = "auto", topic, fetchImpl = fetch, offline = false }) {
  const next = structuredClone(site);
  if (topic !== undefined) {
    next.meta ??= {};
    if (topic) next.meta.image_topic = topic; else delete next.meta.image_topic;
  }
  const slots = mediaSlots(next);
  let cleared = 0;
  if (!["auto", "stock", "source", "refresh", "clear"].includes(mode)) throw new Error(`unknown media mode '${mode}'`);
  if (mode !== "auto") {
    for (const sl of slots) {
      if (sl.media.src && !userOwned(sl.media) && (mode !== "refresh" || sl.media.origin === "stock")) {
        const { src, origin, credit, kind, ...rest } = sl.media;
        sl.set(kind === "video" ? { ...rest, kind: "image" } : rest);
        cleared++;
      }
    }
  }
  if (mode === "clear") return { site: next, filled: 0, cleared };
  let fromSource = 0;
  if (mode === "source") fromSource = await sourceImages(next, ir, runtimeDir);
  // Seeds per query so repeated keywords get different photos.
  const seen = new Map();
  const todo = mediaSlots(next).filter((sl) => !sl.media.src);
  let filled = 0;
  for (let i = 0; i < todo.length; i += 3) {
    await Promise.all(todo.slice(i, i + 3).map(async (sl) => {
      const n = seen.get(sl.query) ?? 0;
      seen.set(sl.query, n + 1);
      const p = await stockPhoto({ query: sl.query, seed: n, aspect: sl.media.aspect, fetchImpl, offline });
      sl.set({ ...sl.media, src: p.src, origin: "stock", ...(p.credit ? { credit: p.credit } : {}), kind: "image" });
      filled++;
    }));
  }
  return { site: next, filled, cleared, from_source: fromSource };
}

/** "Another photo" for one slot. */
export async function pickMedia({ query, seed = 1, aspect, fetchImpl = fetch }) {
  return stockPhoto({ query, seed, aspect, fetchImpl });
}

/** Read ir.json + site.json of a project dir (Rust passes the dir). */
export async function fillProjectMedia({ projectDir, runtimeDir, mode, topic }) {
  const site = JSON.parse(await fs.readFile(path.join(projectDir, "site.json"), "utf8"));
  const ir = JSON.parse(await fs.readFile(path.join(projectDir, "ir.json"), "utf8"));
  return fillMedia({ site, ir, runtimeDir, mode, topic });
}
