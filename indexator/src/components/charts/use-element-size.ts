"use client";

import { useCallback, useState, useSyncExternalStore } from "react";

export interface ElementSize {
  width: number;
  height: number;
}

const ZERO: ElementSize = { width: 0, height: 0 };

/**
 * The content-box size of an element, kept current with a ResizeObserver. Returns `{0, 0}` until
 * the element is mounted (and on the server), so charts render their reserved frame first.
 */
export function useElementSize<T extends Element>(): [(node: T | null) => void, ElementSize] {
  const [size, setSize] = useState<ElementSize>(ZERO);
  const ref = useCallback((node: T | null) => {
    if (!node) return;
    const measure = (width: number, height: number) => {
      const next = { width: Math.round(width), height: Math.round(height) };
      setSize((current) =>
        current.width === next.width && current.height === next.height ? current : next,
      );
    };
    const rect = node.getBoundingClientRect();
    measure(rect.width, rect.height);
    const observer = new ResizeObserver(([entry]) => {
      if (entry) measure(entry.contentRect.width, entry.contentRect.height);
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return [ref, size];
}

function subscribeReducedMotion(onChange: () => void) {
  const query = window.matchMedia("(prefers-reduced-motion: reduce)");
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

/** `true` when the user asked for reduced motion (always `false` on the server). */
export function usePrefersReducedMotion(): boolean {
  return useSyncExternalStore(
    subscribeReducedMotion,
    () => window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    () => false,
  );
}
