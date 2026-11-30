"use client";

import { useLayoutEffect, useState } from "react";

/** Height of the sticky PR header, so sticky group headers sit right below it. 0 when the header isn't mounted. */
export function useStickyTop(): number {
  const [top, setTop] = useState(0);
  useLayoutEffect(() => {
    const el = document.querySelector<HTMLElement>("[data-pr-detail-header]");
    if (!el) return;
    const measure = () => setTop(el.getBoundingClientRect().height);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return top;
}
