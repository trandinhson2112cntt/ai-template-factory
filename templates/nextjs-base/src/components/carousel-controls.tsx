"use client";
// Prev / next arrows (and optional autoplay) for an items track shown as a carousel
// (section.style.items.layout = "carousel"). The track itself is plain CSS scroll-snap
// (globals.css), so it still scrolls by touch / trackpad without this component.
import { useEffect, useRef } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

export function CarouselControls({ autoplay }: { autoplay?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!autoplay) return;
    const track = ref.current?.previousElementSibling as HTMLElement | null;
    if (!track || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let paused = false;
    const pause = () => (paused = true);
    const resume = () => (paused = false);
    track.addEventListener("pointerenter", pause);
    track.addEventListener("pointerleave", resume);
    const t = setInterval(() => !paused && step(track, 1, true), 4000);
    return () => { clearInterval(t); track.removeEventListener("pointerenter", pause); track.removeEventListener("pointerleave", resume); };
  }, [autoplay]);
  const go = (dir: number) => {
    const track = ref.current?.previousElementSibling as HTMLElement | null;
    if (track) step(track, dir, false);
  };
  const btn = "flex size-10 items-center justify-center rounded-full border bg-card text-card-foreground shadow-1 transition hover:bg-muted";
  return (
    <div ref={ref} data-slot="carousel-controls" className="mt-4 flex justify-end gap-2">
      <button type="button" className={btn} aria-label="Previous" onClick={() => go(-1)}><ChevronLeft className="size-5" /></button>
      <button type="button" className={btn} aria-label="Next" onClick={() => go(1)}><ChevronRight className="size-5" /></button>
    </div>
  );
}

function step(track: HTMLElement, dir: number, wrap: boolean) {
  const first = track.firstElementChild as HTMLElement | null;
  const gap = parseFloat(getComputedStyle(track).columnGap) || 0;
  const by = (first?.getBoundingClientRect().width ?? track.clientWidth) + gap;
  const end = track.scrollLeft + track.clientWidth >= track.scrollWidth - 4;
  if (wrap && dir > 0 && end) track.scrollTo({ left: 0, behavior: "smooth" });
  else track.scrollBy({ left: dir * by, behavior: "smooth" });
}
