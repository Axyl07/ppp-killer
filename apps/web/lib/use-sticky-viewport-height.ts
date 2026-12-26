"use client";

import { type RefObject, useEffect } from "react";

/**
 * Dynamically constrains a `lg:sticky` rail's max-height to fit cleanly inside
 * the remaining viewport from its current top position down to a 16px bottom
 * margin. At scrollY=0 the rail fits 100% above the fold; as the user scrolls
 * the outer page down and the rail sticks to `top-4`, its height smoothly
 * expands to `calc(100vh - 2rem)`.
 */
export function useStickyViewportHeight(ref: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    let rafId = 0;

    const update = () => {
      rafId = 0;
      const node = ref.current;
      if (!node) return;
      if (window.innerWidth < 1024) {
        node.style.maxHeight = "";
        return;
      }
      const rect = node.getBoundingClientRect();
      const topOffset = Math.max(16, Math.round(rect.top));
      const available = Math.max(280, window.innerHeight - topOffset - 16);
      node.style.maxHeight = `${available}px`;
    };

    const schedule = () => {
      if (rafId !== 0) return;
      rafId = window.requestAnimationFrame(update);
    };

    update();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule, { passive: true });
    return () => {
      if (rafId !== 0) window.cancelAnimationFrame(rafId);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
    };
  }, [ref]);
}
