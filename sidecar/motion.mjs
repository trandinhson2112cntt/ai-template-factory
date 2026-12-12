// Motion capture: what moves on the page, how, and when.
//  1. Hero frames: viewport screenshots at 0 / 700 / 1600 ms after load (JS-driven intros:
//     GSAP, Framer Motion, Lottie, typewriters). Rust diffs them; Claude only sees them if they differ.
//  2. Scroll pass: before/after snapshot of below-the-fold elements -> "reveal on scroll" (fade/slide/scale),
//     plus document.getAnimations() sampled at every step (CSS animations, CSS transitions, WAAPI).
//  3. @keyframes rules from stylesheets.
//  4. Hover sampling on a few buttons/cards/links: computed style before/after hover.
//  5. Library fingerprints (gsap, ScrollTrigger, AOS, Framer Motion, Lottie, Swiper, Lenis...).
import path from "node:path";

export async function captureHeroFrames(page, outDir) {
  const times = [0, 400, 1400];
  const frames = [];
  let last = 0;
  for (const t of times) {
    await page.waitForTimeout(t - last);
    last = t;
    const p = path.join(outDir, `hero-frame-${t}.png`);
    await page.screenshot({ path: p });
    frames.push({ t_ms: t, path: p });
  }
  return frames;
}

/** Mark below-the-fold elements and store their initial (pre-scroll) visual state. */
export function snapshotBeforeScroll(page) {
  return page.evaluate(() => {
    const vh = window.innerHeight;
    let n = 0;
    for (const el of document.body.querySelectorAll("*")) {
      const r = el.getBoundingClientRect();
      if (r.top < vh || r.width < 8 || r.height < 8) continue;
      const cs = getComputedStyle(el);
      const op = Number(cs.opacity);
      const tf = cs.transform;
      if (op < 0.6 || (tf && tf !== "none") || cs.clipPath !== "none" || cs.filter.includes("blur")) {
        el.setAttribute("data-studio-m", String(n++));
        el.__studioBefore = { opacity: op, transform: tf, clipPath: cs.clipPath, filter: cs.filter };
      }
      if (n > 600) break;
    }
    return n;
  });
}

/** Scroll down the page; sample running animations at each step. Returns the samples. */
export function scrollAndSample(page, maxH) {
  return page.evaluate(async (maxH) => {
    const seen = new Map();
    const describe = (el) => {
      if (!el || !el.tagName) return null;
      const cls = typeof el.className === "string" ? el.className.split(/\s+/).filter((c) => c && c.length < 30).slice(0, 2).join(".") : "";
      return el.tagName.toLowerCase() + (cls ? "." + cls : "");
    };
    const sample = () => {
      for (const a of document.getAnimations()) {
        const eff = a.effect;
        const target = eff && eff.target;
        const timing = eff && eff.getComputedTiming ? eff.getComputedTiming() : {};
        let props = [];
        try { props = [...new Set((eff.getKeyframes?.() ?? []).flatMap((k) => Object.keys(k).filter((x) => !["offset", "computedOffset", "easing", "composite"].includes(x))))]; } catch {}
        const kind = a.constructor.name; // CSSAnimation | CSSTransition | Animation (WAAPI)
        const name = a.animationName || a.transitionProperty || (a.id || "");
        const key = `${kind}|${name}|${describe(target)}|${props.join(",")}`;
        if (seen.has(key)) { seen.get(key).count++; continue; }
        const r = target?.getBoundingClientRect?.();
        seen.set(key, {
          kind, name, target: describe(target), props,
          y: r ? Math.round(r.top + window.scrollY) : null,
          duration_ms: typeof timing.duration === "number" ? Math.round(timing.duration) : null,
          delay_ms: Math.round(timing.delay || 0),
          iterations: timing.iterations === Infinity ? "infinite" : timing.iterations ?? 1,
          easing: timing.easing || eff?.getTiming?.().easing || null,
          count: 1,
        });
      }
    };
    sample();
    const step = window.innerHeight * 0.7;
    for (let y = 0; y < Math.min(document.body.scrollHeight, maxH); y += step) {
      window.scrollTo(0, y);
      await new Promise((r) => setTimeout(r, 90));
      sample();
      await new Promise((r) => setTimeout(r, 260));
      sample();
    }
    window.scrollTo(0, document.body.scrollHeight);
    await new Promise((r) => setTimeout(r, 600));
    sample();
    return [...seen.values()].slice(0, 300);
  }, maxH);
}

/** Compare marked elements with their pre-scroll state: what got revealed and how. */
export function detectReveals(page) {
  return page.evaluate(() => {
    const parseTranslate = (tf) => {
      if (!tf || tf === "none") return { x: 0, y: 0, s: 1 };
      const m = tf.match(/matrix\(([^)]+)\)/);
      if (m) { const v = m[1].split(",").map(Number); return { x: v[4], y: v[5], s: Math.hypot(v[0], v[1]) }; }
      const m3 = tf.match(/matrix3d\(([^)]+)\)/);
      if (m3) { const v = m3[1].split(",").map(Number); return { x: v[12], y: v[13], s: Math.hypot(v[0], v[1]) }; }
      return { x: 0, y: 0, s: 1 };
    };
    const out = [];
    for (const el of document.querySelectorAll("[data-studio-m]")) {
      const b = el.__studioBefore;
      if (!b) continue;
      const cs = getComputedStyle(el);
      const after = { opacity: Number(cs.opacity), transform: cs.transform };
      const t0 = parseTranslate(b.transform), t1 = parseTranslate(after.transform);
      const faded = after.opacity - b.opacity > 0.3;
      const dx = t0.x - t1.x, dy = t0.y - t1.y, ds = t0.s - t1.s;
      const moved = Math.abs(dx) > 4 || Math.abs(dy) > 4 || Math.abs(ds) > 0.03;
      const unclipped = b.clipPath !== "none" && cs.clipPath === "none";
      const unblurred = b.filter.includes("blur") && !cs.filter.includes("blur");
      if (!faded && !moved && !unclipped && !unblurred) continue;
      let effect = "fade";
      if (Math.abs(dy) > 4) effect = dy > 0 ? "fade_up" : "fade_down";
      else if (Math.abs(dx) > 4) effect = dx > 0 ? "fade_left" : "fade_right";
      else if (Math.abs(ds) > 0.03) effect = "scale";
      else if (unclipped) effect = "clip";
      else if (unblurred) effect = "blur";
      const r = el.getBoundingClientRect();
      out.push({
        effect,
        offset_px: Math.round(Math.abs(dy) || Math.abs(dx)),
        y: Math.round(r.top + window.scrollY), h: Math.round(r.height),
        tag: el.tagName.toLowerCase(),
        transition_ms: Math.round(parseFloat(cs.transitionDuration) * 1000) || null,
        transition_delay_ms: Math.round(parseFloat(cs.transitionDelay) * 1000) || 0,
        easing: cs.transitionTimingFunction,
        aos: el.getAttribute("data-aos"),
      });
    }
    return out.slice(0, 300);
  });
}

export function collectKeyframesAndLibraries(page) {
  return page.evaluate(() => {
    const keyframes = [];
    for (const sheet of document.styleSheets) {
      let rules;
      try { rules = sheet.cssRules; } catch { continue; }
      for (const r of rules) {
        if (r.type === CSSRule.KEYFRAMES_RULE) {
          const props = new Set();
          for (const k of r.cssRules) for (const p of k.style) props.add(p);
          keyframes.push({ name: r.name, steps: r.cssRules.length, props: [...props].slice(0, 8) });
        }
      }
    }
    const w = window;
    const libs = [];
    if (w.gsap || w.TweenMax) libs.push("gsap");
    if (w.ScrollTrigger || w.gsap?.plugins?.scrollTrigger) libs.push("gsap-scrolltrigger");
    if (w.AOS || document.querySelector("[data-aos]")) libs.push("aos");
    if (document.querySelector("[data-framer-appear-id],[data-framer-component-type]") || w.__framer_importFromPackage) libs.push("framer-motion");
    if (w.lottie || w.bodymovin || document.querySelector("lottie-player,dotlottie-player")) libs.push("lottie");
    if (w.Swiper || document.querySelector(".swiper")) libs.push("swiper");
    if (w.lenis || w.Lenis || document.documentElement.classList.contains("lenis")) libs.push("lenis-smooth-scroll");
    if (w.LocomotiveScroll || document.querySelector("[data-scroll-container]")) libs.push("locomotive-scroll");
    if (w.anime) libs.push("animejs");
    if (document.querySelector("[data-motion],[style*='will-change']")) libs.push("will-change-hints");
    const reduceMotionCss = [...document.styleSheets].some((s) => { try { return [...s.cssRules].some((r) => r.conditionText?.includes("prefers-reduced-motion")); } catch { return false; } });
    return { keyframes: keyframes.slice(0, 60), libraries: libs, respects_reduced_motion: reduceMotionCss };
  });
}

/** Hover a few interactive elements and diff their computed style. */
export async function sampleHovers(page, max = 8) {
  const candidates = await page.evaluate((max) => {
    const pick = [];
    const sels = ["button", "a[class*='btn'],a[class*='button']", "[class*='card'] a,[class*='card']", "nav a", "a"];
    const used = new Set();
    for (const sel of sels) {
      for (const el of document.querySelectorAll(sel)) {
        if (pick.length >= max) break;
        const r = el.getBoundingClientRect();
        if (r.width < 24 || r.height < 16 || r.width > 900 || used.has(el)) continue;
        const cs = getComputedStyle(el);
        if (cs.visibility === "hidden" || Number(cs.opacity) < 0.5) continue;
        used.add(el);
        el.setAttribute("data-studio-h", String(pick.length));
        pick.push({ i: pick.length, kind: sel.split(/[\[,]/)[0] || "a", tag: el.tagName.toLowerCase() });
      }
    }
    return pick;
  }, max);
  const PROPS = ["transform", "boxShadow", "backgroundColor", "color", "opacity", "borderColor", "textDecorationLine", "filter"];
  const read = (i) => page.evaluate(({ i, PROPS }) => {
    const el = document.querySelector(`[data-studio-h="${i}"]`);
    if (!el) return null;
    const cs = getComputedStyle(el);
    return Object.fromEntries([...PROPS.map((p) => [p, cs[p]]), ["transitionDuration", cs.transitionDuration], ["transitionTimingFunction", cs.transitionTimingFunction]]);
  }, { i, PROPS });
  const out = [];
  for (const c of candidates) {
    try {
      const loc = page.locator(`[data-studio-h="${c.i}"]`);
      await loc.scrollIntoViewIfNeeded({ timeout: 2000 });
      await page.mouse.move(0, 0);
      await page.waitForTimeout(150);
      const before = await read(c.i);
      await loc.hover({ timeout: 2000 });
      await page.waitForTimeout(450);
      const after = await read(c.i);
      if (!before || !after) continue;
      const changed = PROPS.filter((p) => before[p] !== after[p]);
      if (changed.length) {
        out.push({
          tag: c.tag, kind: c.kind, changed,
          diff: Object.fromEntries(changed.map((p) => [p, [before[p], after[p]]])),
          transition: before.transitionDuration, easing: before.transitionTimingFunction,
        });
      }
    } catch {}
  }
  await page.mouse.move(0, 0);
  return out;
}
