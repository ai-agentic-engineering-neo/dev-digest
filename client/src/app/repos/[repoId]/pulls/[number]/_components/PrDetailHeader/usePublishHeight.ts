"use client";

import React from "react";

/**
 * Publishes the element's rendered height as a CSS variable on its parent, so
 * that sticky content further down can sit right under it. The variable is
 * removed with the element.
 */
export function usePublishHeight<T extends HTMLElement>(cssVar: string) {
  const ref = React.useRef<T>(null);

  React.useLayoutEffect(() => {
    const element = ref.current;
    const parent = element?.parentElement;
    if (!element || !parent) return;
    const publish = () => parent.style.setProperty(cssVar, `${element.offsetHeight}px`);
    publish();
    const observer = new ResizeObserver(publish);
    observer.observe(element, { box: "border-box" });
    return () => {
      observer.disconnect();
      parent.style.removeProperty(cssVar);
    };
  }, [cssVar]);

  return ref;
}
