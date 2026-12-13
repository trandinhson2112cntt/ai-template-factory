// Layout facts of the source page: WHERE things are and how they look, never WHAT they say.
// Text blocks, buttons, media boxes, inputs and repeated card groups, with page coordinates,
// font size/weight/colour and character counts. No text strings. Photo URLs (media[].src,
// video poster) are recorded so a demo page can show the source's photos in the same slots
// (the user replaces them before publishing); logos and icons never get a URL.
// Runs inside the page via page.evaluate, so extractLayoutInPage must be self-contained.

export function extractLayoutInPage({ maxH }) {
  const scrollY = window.scrollY;
  const vw = window.innerWidth;
  const clean = (s) => (s || "").replace(/\s+/g, " ").trim();
  const box = (r) => ({ x: Math.round(r.left), y: Math.round(r.top + scrollY), w: Math.round(r.width), h: Math.round(r.height) });
  const hiddenAncestor = new WeakMap();
  const ancestorsVisible = (el) => {
    const p = el.parentElement;
    if (!p || p === document.body) return true;
    if (hiddenAncestor.has(p)) return hiddenAncestor.get(p);
    const cs = getComputedStyle(p);
    const r = p.getBoundingClientRect();
    let ok = !(cs.display === "none" || cs.visibility === "hidden" || Number(cs.opacity) < 0.05)
      && !((r.width < 2 || r.height < 2) && cs.overflow !== "visible");
    if (ok) ok = ancestorsVisible(p);
    hiddenAncestor.set(p, ok);
    return ok;
  };
  const visible = (el, r) => {
    if (r.width < 2 || r.height < 2) return false;
    if (r.top + scrollY > maxH || r.right < 0 || r.left > vw) return false;
    const cs = getComputedStyle(el);
    if (cs.visibility === "hidden" || cs.display === "none" || Number(cs.opacity) < 0.05) return false;
    return ancestorsVisible(el);
  };
  const transparent = (c) => !c || c === "transparent" || /rgba\([^)]*,\s*0\)$/.test(c);
  // inline-block is NOT a stop: split-text animations wrap every letter or word in one.
  const BLOCK = new Set(["block", "flex", "grid", "list-item", "table", "flow-root", "table-cell"]);
  const INLINE_TAGS = new Set(["span", "strong", "em", "b", "i", "small", "sup", "sub", "br", "mark", "abbr", "time", "code", "u"]);
  const SKIP = new Set(["script", "style", "noscript", "template", "svg", "path", "head", "iframe", "select", "option"]);
  const inNav = (el) => !!el.closest("nav,header,[role=navigation],[role=banner]");
  const httpUrl = (u) => { try { const x = new URL(u, location.href); return /^https?:$/.test(x.protocol) ? x.href : undefined; } catch { return undefined; } };
  // Biggest candidate of a srcset (lazy loaders often keep the real image there).
  const fromSrcset = (ss) => (ss || "").split(",").map((p) => p.trim().split(/\s+/)).filter((p) => p[0])
    .sort((a, b) => (parseFloat(b[1]) || 0) - (parseFloat(a[1]) || 0))[0]?.[0];
  const imgSrc = (el) => httpUrl(el.currentSrc || el.src || el.dataset?.src || fromSrcset(el.srcset || el.dataset?.srcset));
  const bgUrl = (bi) => { const m = /url\((['"]?)(.*?)\1\)/.exec(bi || ""); return m ? httpUrl(m[2]) : undefined; };

  const texts = [], buttons = [], media = [], inputs = [], groups = [];
  const all = document.body ? [...document.body.querySelectorAll("*")] : [];

  // Text blocks: the smallest block-level element holding a run of text.
  const seen = new Set();
  for (const el of all) {
    if (SKIP.has(el.tagName.toLowerCase())) continue;
    if (![...el.childNodes].some((c) => c.nodeType === 3 && c.textContent.trim())) continue;
    let holder = el;
    while (holder.parentElement && holder.parentElement !== document.body) {
      const t = holder.tagName.toLowerCase();
      if (t === "a" || t === "button" || /^h[1-6]$/.test(t)) break;
      if (BLOCK.has(getComputedStyle(holder).display) && !INLINE_TAGS.has(t)) break;
      holder = holder.parentElement;
    }
    if (seen.has(holder)) continue;
    seen.add(holder);
    const r = holder.getBoundingClientRect();
    if (!visible(holder, r)) continue;
    const text = clean(holder.innerText);
    if (!text) continue;
    const cs = getComputedStyle(holder);
    const tag = holder.tagName.toLowerCase();
    texts.push({
      ...box(r), chars: text.length, words: text.split(" ").length,
      lines: Math.max(1, Math.round(r.height / (parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.3 || 20))),
      size: parseFloat(cs.fontSize) || 16, weight: Number(cs.fontWeight) || 400, color: cs.color, align: cs.textAlign,
      upper: cs.textTransform === "uppercase", heading: /^h[1-6]$/.test(tag) ? Number(tag[1]) : 0,
      link: !!holder.closest("a,button,[role=button]"), nav: inNav(holder),
    });
  }

  for (const el of document.querySelectorAll("a[href],button,[role=button],input[type=submit]")) {
    const r = el.getBoundingClientRect();
    if (!visible(el, r)) continue;
    const label = clean(el.innerText || el.value || el.getAttribute("aria-label"));
    const cs = getComputedStyle(el);
    const filled = !transparent(cs.backgroundColor);
    const bordered = parseFloat(cs.borderTopWidth) > 0 && !transparent(cs.borderTopColor);
    // Big clickable boxes are cards, not buttons (they show up in groups).
    const card = r.height > 90 || r.width > 480;
    const smallIcon = [...el.querySelectorAll("svg,img")].some((i) => { const ir = i.getBoundingClientRect(); return ir.width > 0 && ir.width <= 24; });
    const hasMedia = [...el.querySelectorAll("img,svg,video")].some((i) => { const ir = i.getBoundingClientRect(); return ir.width >= 32 && ir.height >= 24; });
    buttons.push({
      ...box(r), chars: label.length, icon_only: !label || label.length <= 1, card, has_media: hasMedia,
      button: !card && (filled || bordered || el.tagName === "BUTTON"),
      filled, bordered, bg: filled ? cs.backgroundColor : null, color: cs.color,
      border: bordered ? cs.borderTopColor : null, radius: parseFloat(cs.borderTopLeftRadius) || 0,
      size: parseFloat(cs.fontSize) || 16, weight: Number(cs.fontWeight) || 400,
      nav: inNav(el), dropdown: !card && !!label && (el.getAttribute("aria-haspopup") === "true" || el.getAttribute("aria-expanded") !== null || (inNav(el) && smallIcon && !filled)),
    });
  }

  for (const el of document.querySelectorAll("img,video,svg,canvas")) {
    const tag = el.tagName.toLowerCase();
    if (tag === "svg" && el.parentElement?.closest("svg")) continue;
    const r = el.getBoundingClientRect();
    if (!visible(el, r) || r.width < 16 || r.height < 12) continue;
    const cs = getComputedStyle(el);
    const kind = tag === "img" ? "image" : tag === "video" ? "video" : tag === "svg" ? (r.width >= 60 ? "logo" : "icon") : "canvas";
    const urls = kind === "image" ? { src: imgSrc(el) } : kind === "video" ? { src: httpUrl(el.currentSrc || el.src || el.querySelector("source")?.src), poster: el.poster ? httpUrl(el.poster) : undefined } : {};
    media.push({ ...box(r), kind, radius: parseFloat(cs.borderTopLeftRadius) || 0, nav: inNav(el), link: !!el.closest("a"), ...urls });
  }
  for (const el of all) {
    const bi = getComputedStyle(el).backgroundImage;
    if (!bi || !bi.includes("url(")) continue;
    const r = el.getBoundingClientRect();
    if (r.width * r.height < 20_000 || !visible(el, r)) continue;
    media.push({ ...box(r), kind: "image", background: true, radius: parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0, nav: inNav(el), link: false, src: bgUrl(bi) });
  }

  for (const el of document.querySelectorAll("input:not([type=hidden]):not([type=submit]),textarea,select")) {
    const r = el.getBoundingClientRect();
    if (!visible(el, r)) continue;
    const cs = getComputedStyle(el);
    // The input box is often drawn by a wrapper (pill with border); report the wrapper when it is close in size.
    const wrap = el.parentElement;
    const wr = wrap?.getBoundingClientRect();
    const useWrap = wr && wr.width < r.width * 1.6 && wr.height < r.height * 2 && wr.height >= r.height;
    const wcs = useWrap ? getComputedStyle(wrap) : cs;
    inputs.push({
      ...box(useWrap ? wr : r), type: el.type || el.tagName.toLowerCase(), nav: inNav(el),
      radius: parseFloat(wcs.borderTopLeftRadius) || 0,
      border: parseFloat(wcs.borderTopWidth) > 0 ? wcs.borderTopColor : null,
    });
  }

  // Repeated groups: >= 2 siblings with the same tag + first class, card-sized, each holding text.
  const sig = (el) => el.tagName + "." + ((typeof el.className === "string" ? el.className : "").trim().split(/\s+/)[0] || "");
  for (const el of all) {
    if (el.children.length < 2 || SKIP.has(el.tagName.toLowerCase())) continue;
    const counts = new Map();
    for (const c of el.children) counts.set(sig(c), (counts.get(sig(c)) ?? 0) + 1);
    const [best, n] = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
    if (n < 2) continue;
    const kids = [...el.children].filter((c) => sig(c) === best).map((c) => [c, c.getBoundingClientRect()])
      .filter(([c, r]) => r.width >= 60 && r.height >= 30 && visible(c, r) && clean(c.innerText));
    if (kids.length < 2) continue;
    // Repeated items look alike: similar width (a big card next to a small link is not a group).
    const ws = kids.map(([, kr]) => kr.width).sort((a, b) => a - b);
    if (ws[0] < ws[ws.length - 1] * 0.6) continue;
    const cs = getComputedStyle(kids[0][0]);
    groups.push({
      ...box(el.getBoundingClientRect()), nav: inNav(el),
      items: kids.map(([, kr]) => box(kr)),
      item_bg: transparent(cs.backgroundColor) ? null : cs.backgroundColor,
      item_radius: parseFloat(cs.borderTopLeftRadius) || 0,
      item_blur: cs.backdropFilter && cs.backdropFilter !== "none",
    });
  }

  // Panels: big boxes with their own opaque background inside a section (dark cards, tinted
  // blocks). Skips <body>/<html> and boxes as wide as the page (those are section bands).
  const panels = [];
  for (const el of all) {
    const cs = getComputedStyle(el);
    if (transparent(cs.backgroundColor)) continue;
    const r = el.getBoundingClientRect();
    if (r.width < vw * 0.35 || r.width > vw * 0.95 || r.height < 160 || !visible(el, r)) continue;
    panels.push({ ...box(r), bg: cs.backgroundColor, radius: parseFloat(cs.borderTopLeftRadius) || 0 });
  }

  return { texts, buttons, media, inputs, groups, panels };
}
