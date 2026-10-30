"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";

/**
 * Jumps to `#section` links (e.g. /episodes/…#progress) on pages that stream in: the browser's own
 * jump happens before the section exists. Waits for the element, scrolls to it, and keeps it in
 * place while the content above it is still loading — unless the user scrolls first.
 */
export function HashScroll() {
  const pathname = usePathname();
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let touched = false;
    const stop = () => {
      touched = true;
    };
    const go = () => {
      clearTimeout(timer);
      touched = false;
      const id = decodeURIComponent(window.location.hash.slice(1));
      if (!id) return;
      let tries = 0;
      let settled = 0;
      const tick = () => {
        if (touched) return;
        const el = document.getElementById(id);
        if (el) {
          const off = el.getBoundingClientRect().top - (parseFloat(getComputedStyle(el).scrollMarginTop) || 0);
          if (Math.abs(off) > 4) el.scrollIntoView({ block: "start" });
          // Stay on it for a moment while earlier sections finish loading above it.
          if (++settled >= 8) return;
        } else if (++tries > 60) return;
        timer = setTimeout(tick, 150);
      };
      timer = setTimeout(tick, 50);
    };
    go();
    window.addEventListener("hashchange", go);
    window.addEventListener("wheel", stop, { passive: true });
    window.addEventListener("touchmove", stop, { passive: true });
    window.addEventListener("keydown", stop);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("hashchange", go);
      window.removeEventListener("wheel", stop);
      window.removeEventListener("touchmove", stop);
      window.removeEventListener("keydown", stop);
    };
  }, [pathname]);
  return null;
}
