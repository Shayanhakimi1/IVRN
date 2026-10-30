"use client";

import { useEffect, useRef, useState } from "react";

/**
 * The rendered width of a chart, so its SVG coordinates are real pixels and 11px text stays 11px
 * at any card width. Starts at `initial` (server render), then follows the container.
 */
export function useWidth(initial: number, min = 280) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(initial);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setWidth(Math.max(min, Math.round(entry.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, [min]);
  return [ref, width] as const;
}
