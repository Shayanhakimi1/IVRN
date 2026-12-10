"use client";

import { useEffect, useLayoutEffect } from "react";

/**
 * Elements marked `data-reveal` start hidden and ease in as they scroll into view, once each.
 * The `data-sr` flag on <html> that hides them is set before first paint by the `reveal-boot`
 * script in RootLayout (and ensured before paint on client navigations here). If JS never runs,
 * the boot timer removes `data-sr` so nothing stays hidden.
 */
export function ScrollReveal() {
  useLayoutEffect(() => {
    const root = document.documentElement;
    (window as unknown as { __revealOk?: boolean }).__revealOk = true;
    root.dataset.sr = "";
    return () => {
      delete root.dataset.sr;
      (window as unknown as { __revealOk?: boolean }).__revealOk = false;
    };
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    const items = Array.from(document.querySelectorAll<HTMLElement>("[data-reveal]"));
    if (!("IntersectionObserver" in window)) {
      delete root.dataset.sr;
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          e.target.setAttribute("data-shown", "");
          observer.unobserve(e.target);
        }
      },
      { rootMargin: "0px 0px -6% 0px", threshold: 0 },
    );
    items.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, []);
  return null;
}
