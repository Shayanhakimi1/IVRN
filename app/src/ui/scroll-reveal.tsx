"use client";

import { useEffect } from "react";

/**
 * Elements marked `data-reveal` start hidden and ease in as they scroll into view, once each.
 * The `data-sr` flag on <html> that hides them is set by RevealBoot before the first paint; if this
 * script never runs, RevealBoot's timer takes the flag off again, so nothing stays hidden.
 */
export function ScrollReveal() {
  useEffect(() => {
    const root = document.documentElement;
    (window as unknown as { __revealOk?: boolean }).__revealOk = true;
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

/** Inline, before the content: hide reveal targets before paint, with a safety timeout. */
export function RevealBoot() {
  return (
    <script
      dangerouslySetInnerHTML={{
        __html: "document.documentElement.dataset.sr='';setTimeout(function(){if(!window.__revealOk)delete document.documentElement.dataset.sr},2500);",
      }}
    />
  );
}
