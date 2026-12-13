"use client";
// Click-to-edit bridge for the desktop app's preview (rendered only when NEXT_PUBLIC_STUDIO_EDIT=1,
// which the app sets for `next dev`; exports never include it).
//
// Hover outlines the block under the pointer; a click selects it and tells the parent window
// which section and content path it is (e.g. section "hero", path "items.1.media"), so the
// editor can open that section and focus the matching field. Links don't navigate in edit mode.
// The parent can ask to highlight/scroll to a section or path with {type:"studio:select"}.
import { useEffect } from "react";

type Target = { el: HTMLElement; section: HTMLElement; path: string | null };

const KIND: [RegExp, string][] = [
  [/(^|\.)media$|^background$/, "image"],
  [/^actions\.\d+$/, "button"],
  [/^links\.\d+$/, "link"],
  [/^items\.\d+$/, "card"],
  [/^(title|subtitle|eyebrow|body|legal)$/, "text"],
  [/^brand$/, "brand"],
];
export const kindOf = (path: string | null) => (path ? KIND.find(([re]) => re.test(path))?.[1] ?? "text" : "section");
const LABEL: Record<string, string> = { image: "Ảnh", button: "Nút", link: "Liên kết", card: "Thẻ", text: "Chữ", brand: "Thương hiệu", section: "Section" };

function resolve(node: EventTarget | null): Target | null {
  if (!(node instanceof Element)) return null;
  const section = node.closest<HTMLElement>("[data-section-id]");
  if (!section) return null;
  const el = node.closest<HTMLElement>("[data-edit]");
  if (el && section.contains(el)) return { el, section, path: el.dataset.edit ?? null };
  // Empty area of a photo/video hero: the background slot.
  if (section.dataset.hasBackground !== undefined) return { el: section, section, path: "background" };
  return { el: section, section, path: null };
}

function box(id: string, color: string, dashed: boolean): HTMLDivElement {
  let b = document.getElementById(id) as HTMLDivElement | null;
  if (!b) {
    b = document.createElement("div");
    b.id = id;
    Object.assign(b.style, {
      position: "fixed", pointerEvents: "none", zIndex: "2147483646", border: `2px ${dashed ? "dashed" : "solid"} ${color}`,
      borderRadius: "4px", transition: "all 80ms ease-out", display: "none", boxSizing: "border-box",
    });
    const tag = document.createElement("span");
    Object.assign(tag.style, {
      position: "absolute", left: "-2px", top: "-22px", background: color, color: "#fff", font: "600 11px/1 system-ui, sans-serif",
      padding: "4px 6px", borderRadius: "4px 4px 4px 0", whiteSpace: "nowrap",
    });
    b.appendChild(tag);
    document.body.appendChild(b);
  }
  return b;
}

function place(b: HTMLDivElement, el: HTMLElement | null, label: string) {
  if (!el) { b.style.display = "none"; return; }
  const r = el.getBoundingClientRect();
  Object.assign(b.style, { display: "block", left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
  const tag = b.firstChild as HTMLSpanElement;
  tag.textContent = label;
  tag.style.top = r.top < 24 ? "0px" : "-22px";
}

const describe = (t: Target) => `${LABEL[kindOf(t.path)]} · ${t.section.dataset.sectionRole}`;

export function EditBridge() {
  useEffect(() => {
    if (window.parent === window) return;
    const hover = box("studio-hover", "#3b82f6", true);
    const picked = box("studio-picked", "#f97316", false);
    let sel: { section: string; path: string | null } | null = null;
    let last: Target | null = null;

    const find = (section: string, path: string | null): HTMLElement | null => {
      const s = document.querySelector<HTMLElement>(`[data-section-id="${CSS.escape(section)}"]`);
      if (!s || !path) return s;
      return s.querySelector<HTMLElement>(`[data-edit="${CSS.escape(path)}"]`) ?? s;
    };
    const redraw = () => {
      place(hover, last?.el ?? null, last ? describe(last) : "");
      if (sel) {
        const el = find(sel.section, sel.path);
        place(picked, el, el ? `${LABEL[kindOf(sel.path)]} · đang sửa` : "");
      } else place(picked, null, "");
    };

    const onMove = (e: MouseEvent) => { last = resolve(e.target); redraw(); };
    const onLeave = () => { last = null; redraw(); };
    const onClick = (e: MouseEvent) => {
      const t = resolve(e.target);
      if (!t) return;
      e.preventDefault();
      e.stopPropagation();
      sel = { section: t.section.dataset.sectionId!, path: t.path };
      redraw();
      window.parent.postMessage({ type: "studio:pick", section: sel.section, role: t.section.dataset.sectionRole, path: t.path, kind: kindOf(t.path) }, "*");
    };
    const onMessage = (e: MessageEvent) => {
      if (e.source !== window.parent || !e.data || e.data.type !== "studio:select") return;
      sel = e.data.section ? { section: String(e.data.section), path: e.data.path ?? null } : null;
      const el = sel && find(sel.section, sel.path);
      if (el && e.data.scroll !== false) el.scrollIntoView({ behavior: "smooth", block: "center" });
      redraw();
    };
    // Forms must not submit in edit mode either.
    const onSubmit = (e: Event) => e.preventDefault();

    document.addEventListener("mousemove", onMove, true);
    document.addEventListener("mouseleave", onLeave);
    document.addEventListener("click", onClick, true);
    document.addEventListener("submit", onSubmit, true);
    window.addEventListener("message", onMessage);
    window.addEventListener("scroll", redraw, true);
    window.addEventListener("resize", redraw);
    // Content hot-reloads after each edit: keep the outline on the moved element.
    const mo = new MutationObserver(() => requestAnimationFrame(redraw));
    mo.observe(document.querySelector("main") ?? document.body, { childList: true, subtree: true });
    window.parent.postMessage({ type: "studio:ready" }, "*");
    return () => {
      document.removeEventListener("mousemove", onMove, true);
      document.removeEventListener("mouseleave", onLeave);
      document.removeEventListener("click", onClick, true);
      document.removeEventListener("submit", onSubmit, true);
      window.removeEventListener("message", onMessage);
      window.removeEventListener("scroll", redraw, true);
      window.removeEventListener("resize", redraw);
      mo.disconnect();
    };
  }, []);
  return null;
}
