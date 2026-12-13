// Crawl one URL with a real Chrome: full-page screenshot, raw HTML,
// computed styles of visible elements, and section candidates.
// Heavy processing (DOM shrinking, token extraction, image cropping) is done in Rust.
import { chromium } from "playwright-core";
import fs from "node:fs/promises";
import path from "node:path";
import { extractLayoutInPage } from "./layout.mjs";
import { captureHeroFrames, collectKeyframesAndLibraries, detectReveals, sampleHovers, scrollAndSample, snapshotBeforeScroll } from "./motion.mjs";

const VIEWPORT = { width: 1440, height: 900 };
const MAX_PAGE_HEIGHT = 16000; // px, stops infinite-scroll pages from exploding

function launchOptions() {
  const exe = process.env.CHROME_PATH;
  if (exe) return { executablePath: exe };
  return { channel: "chrome" }; // use the user's installed Chrome, no bundled download
}

export async function crawl(url, outDir, opts = {}) {
  await fs.mkdir(outDir, { recursive: true });
  const started = Date.now();
  const browser = await chromium.launch({ headless: opts.headless ?? true, ...launchOptions() });
  try {
    const context = await browser.newContext({ viewport: VIEWPORT, deviceScaleFactor: 1 });
    const page = await context.newPage();
    const resp = await page.goto(url, { waitUntil: "domcontentloaded", timeout: 45000 });
    // Intro animations run right after load: capture frames before waiting for the network to settle.
    await page.waitForLoadState("load", { timeout: 15000 }).catch(() => {});
    const heroFrames = opts.motion === false ? [] : await captureHeroFrames(page, outDir);
    await page.waitForLoadState("networkidle", { timeout: 15000 }).catch(() => {});

    // Motion: hero frames first (intro animations run right after load), then the scroll pass,
    // which also triggers lazy images and reveal-on-scroll so the screenshot shows final states.
    const marked = await snapshotBeforeScroll(page);
    const running = await scrollAndSample(page, MAX_PAGE_HEIGHT);
    const reveals = marked ? await detectReveals(page) : [];
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForLoadState("networkidle", { timeout: 8000 }).catch(() => {});
    await page.waitForTimeout(500);

    const extracted = await page.evaluate(extractInPage, { maxH: MAX_PAGE_HEIGHT });
    // Layout facts (geometry and style only, no text or image URLs) for fidelity.
    const layout = await page.evaluate(extractLayoutInPage, { maxH: MAX_PAGE_HEIGHT }).catch((e) => ({ error: String(e) }));
    const height = Math.min(extracted.pageHeight, MAX_PAGE_HEIGHT);

    const screenshotPath = path.join(outDir, "screenshot.png");
    await page.screenshot({
      path: screenshotPath,
      fullPage: true,
      clip: { x: 0, y: 0, width: VIEWPORT.width, height },
      animations: "disabled",
    });

    const { keyframes, libraries, respects_reduced_motion } = await collectKeyframesAndLibraries(page);
    const hovers = opts.motion === false ? [] : await sampleHovers(page);
    await fs.writeFile(path.join(outDir, "motion.json"), JSON.stringify({
      hero_frames: heroFrames, running, reveals, keyframes, hovers, libraries, respects_reduced_motion,
    }, null, 2));

    const html = await page.content();
    await fs.writeFile(path.join(outDir, "page.html"), html);
    await fs.writeFile(path.join(outDir, "styles.json"), JSON.stringify(extracted.nodes));
    await fs.writeFile(path.join(outDir, "sections.json"), JSON.stringify(extracted.sections, null, 2));
    await fs.writeFile(path.join(outDir, "layout.json"), JSON.stringify(layout));
    const meta = {
      url,
      finalUrl: page.url(),
      status: resp?.status() ?? null,
      title: extracted.title,
      lang: extracted.lang,
      viewport: VIEWPORT,
      pageHeight: extracted.pageHeight,
      screenshotHeight: height,
      cssVariables: extracted.cssVariables,
      fontFaces: extracted.fontFaces,
      crawlMs: Date.now() - started,
    };
    await fs.writeFile(path.join(outDir, "meta.json"), JSON.stringify(meta, null, 2));
    return {
      outDir, ...meta, nodeCount: extracted.nodes.length, sectionCount: extracted.sections.length,
      motion: { running: running.length, reveals: reveals.length, hovers: hovers.length, keyframes: keyframes.length, libraries },
    };
  } finally {
    await browser.close();
  }
}

// Runs inside the page. Must be self-contained.
function extractInPage({ maxH }) {
  const PROPS = [
    "color", "backgroundColor", "backgroundImage", "fontFamily", "fontSize", "fontWeight",
    "lineHeight", "letterSpacing", "paddingTop", "paddingRight", "paddingBottom", "paddingLeft",
    "marginTop", "marginBottom", "gap", "borderRadius", "borderTopWidth", "borderTopColor",
    "boxShadow", "display", "textTransform",
    "transitionProperty", "transitionDuration", "transitionTimingFunction", "animationName", "animationDuration",
  ];
  const scrollY = window.scrollY;
  const nodes = [];
  const all = document.body ? document.body.querySelectorAll("*") : [];
  for (const el of all) {
    const tag = el.tagName.toLowerCase();
    if (["script", "style", "noscript", "template", "link", "meta", "path", "g", "defs"].includes(tag)) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) continue;
    const top = r.top + scrollY;
    if (top > maxH) continue;
    const cs = getComputedStyle(el);
    if (cs.visibility === "hidden" || cs.display === "none" || Number(cs.opacity) === 0) continue;
    // Only direct text (not descendants) counts as "this node has text".
    let ownText = "";
    for (const c of el.childNodes) if (c.nodeType === 3) ownText += c.textContent;
    ownText = ownText.trim();
    const style = {};
    for (const p of PROPS) style[p] = cs[p];
    nodes.push({
      tag,
      x: Math.round(r.left), y: Math.round(top), w: Math.round(r.width), h: Math.round(r.height),
      textLen: ownText.length,
      style,
    });
  }

  // Section candidates: walk down from <body> through single wrappers, then take
  // children of the first container that has several tall, (nearly) full-width blocks.
  const vw = window.innerWidth;
  const isBlock = (el) => {
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    return cs.display !== "none" && cs.visibility !== "hidden" && r.height >= 40 && r.width >= vw * 0.6;
  };
  // Children that are blocks, looking through display:contents wrappers (Svelte, React portals).
  const blockKids = (el) => {
    const out = [];
    for (const c of el.children) {
      if (getComputedStyle(c).display === "contents") out.push(...blockKids(c));
      else if (isBlock(c)) out.push(c);
    }
    return out;
  };
  const LANDMARK = new Set(["section", "header", "footer", "nav", "article", "aside"]);
  const container = document.body;
  let blocks = [];
  // Descend into tall blocks (and through single-child wrappers) until we reach
  // section-sized blocks. Short blocks are taken as-is.
  const collect = (parent, depthLeft = 14) => {
    const siblings = blockKids(parent);
    for (const k of siblings) {
      const tag = k.tagName.toLowerCase();
      const h = k.getBoundingClientRect().height;
      const kidsBlocks = blockKids(k);
      // A landmark (or an element with an id) of reasonable height is a section: stop there.
      const landmark = (LANDMARK.has(tag) || k.id) && h <= window.innerHeight * 2.5;
      const tall = h > window.innerHeight * 1.5;
      const wrapper = kidsBlocks.length === 1 && kidsBlocks[0].getBoundingClientRect().height >= h * 0.9;
      if (depthLeft > 0 && !landmark && kidsBlocks.length >= 1 && (tag === "main" || wrapper || siblings.length === 1 || (tall && kidsBlocks.length >= 2))) {
        collect(k, depthLeft - 1);
      } else {
        blocks.push(k);
      }
    }
  };
  collect(container);
  const sections = blocks
    .map((el, i) => {
      const r = el.getBoundingClientRect();
      const heading = el.querySelector("h1,h2,h3");
      return {
        index: i,
        tag: el.tagName.toLowerCase(),
        id: el.id || null,
        className: (typeof el.className === "string" ? el.className : "").split(/\s+/).slice(0, 4).join(" ") || null,
        x: Math.round(r.left), y: Math.round(r.top + scrollY), w: Math.round(r.width), h: Math.round(r.height),
        heading: heading ? heading.textContent.trim().slice(0, 120) : null,
        bg: getComputedStyle(el).backgroundColor,
      };
    })
    .filter((s) => s.y < maxH);

  // :root custom properties, often the site's own design tokens.
  const cssVariables = {};
  try {
    for (const sheet of document.styleSheets) {
      let rules;
      try { rules = sheet.cssRules; } catch { continue; } // cross-origin sheet
      for (const rule of rules) {
        if (rule.selectorText && /(^|,)\s*(:root|html)\s*(,|$)/.test(rule.selectorText)) {
          for (const name of rule.style) if (name.startsWith("--")) cssVariables[name] = rule.style.getPropertyValue(name).trim();
        }
      }
    }
  } catch {}
  const fontFaces = [...document.fonts].filter((f) => f.status === "loaded").map((f) => f.family.replace(/["']/g, ""));

  return {
    title: document.title,
    lang: document.documentElement.lang || null,
    pageHeight: Math.max(document.body.scrollHeight, document.documentElement.scrollHeight),
    nodes,
    sections,
    cssVariables: Object.fromEntries(Object.entries(cssVariables).slice(0, 300)),
    fontFaces: [...new Set(fontFaces)],
  };
}

/** Full-page screenshot of a generated site at the crawl viewport, for the similarity score.
 *  Reduced motion so reveal-on-scroll content is visible, and a scroll pass for lazy content. */
export async function shoot(url, outPath, opts = {}) {
  const browser = await chromium.launch({ headless: true, ...launchOptions() });
  try {
    const context = await browser.newContext({ viewport: VIEWPORT, deviceScaleFactor: 1, reducedMotion: "reduce" });
    const page = await context.newPage();
    await page.goto(url, { waitUntil: "load", timeout: 90000 });
    await page.waitForLoadState("networkidle", { timeout: 15000 }).catch(() => {});
    await page.evaluate(async (maxH) => {
      for (let y = 0; y < Math.min(document.body.scrollHeight, maxH); y += 700) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 60)); }
      window.scrollTo(0, 0);
    }, MAX_PAGE_HEIGHT);
    await page.evaluate(() => document.fonts?.ready).catch(() => {});
    await page.waitForTimeout(opts.settleMs ?? 400);
    const height = Math.min(await page.evaluate(() => Math.max(document.body.scrollHeight, document.documentElement.scrollHeight)), MAX_PAGE_HEIGHT);
    await page.screenshot({ path: outPath, fullPage: true, clip: { x: 0, y: 0, width: VIEWPORT.width, height }, animations: "disabled" });
    return { path: outPath, height };
  } finally {
    await browser.close();
  }
}
