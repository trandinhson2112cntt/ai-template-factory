"use client";
// Reveals sections that have data-motion-entrance when they scroll into view.
// Content stays visible without JS: the hidden start state only applies once
// <html> has the "motion-ready" class, which this component adds.
import { useEffect } from "react";

export function MotionObserver() {
  useEffect(() => {
    const root = document.documentElement;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const targets = document.querySelectorAll<HTMLElement>("[data-motion-entrance]");
    if (!targets.length) return;
    // Children of each section get their index for staggering.
    targets.forEach((section) => {
      const items = section.querySelectorAll<HTMLElement>(":scope > div > *, [data-slot='card']");
      items.forEach((el, i) => el.style.setProperty("--motion-i", String(i)));
    });
    root.classList.add("motion-ready");
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) {
            e.target.classList.add("is-inview");
            io.unobserve(e.target);
          }
        }
      },
      { threshold: 0.12, rootMargin: "0px 0px -5% 0px" },
    );
    targets.forEach((t) => io.observe(t));
    return () => io.disconnect();
  }, []);
  return null;
}
