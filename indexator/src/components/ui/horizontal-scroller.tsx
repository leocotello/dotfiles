"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

import { cn } from "@/lib/utils/cn";

const GAPS = { sm: "gap-2", md: "gap-4", lg: "gap-6" } as const;

export interface HorizontalScrollerProps extends React.ComponentProps<"div"> {
  /** Names the scrolling region for assistive tech ("Trending indices"). */
  "aria-label": string;
  gap?: keyof typeof GAPS;
  /**
   * Let the row run to the screen edges inside a padded page (cards peek in from the side on
   * phones). The first and last item still align with the page gutter.
   */
  bleed?: boolean;
  /** Classes for the scrolling track (e.g. item sizing: `[&>*]:w-72`). */
  trackClassName?: string;
}

/**
 * A snap-scrolling row: swipe on touch, arrow buttons on desktop, soft fades where content
 * continues. Children are the items; give them a width (`className="w-72"`).
 *
 * @example
 * <HorizontalScroller aria-label="Trending indices" bleed>
 *   {indices.map((index) => <IndexCard key={index.id} index={index} className="w-72" />)}
 * </HorizontalScroller>
 */
export function HorizontalScroller({
  gap = "md",
  bleed = false,
  className,
  trackClassName,
  children,
  "aria-label": ariaLabel,
  ...props
}: HorizontalScrollerProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ start: false, end: false });

  const measure = useCallback(() => {
    const track = trackRef.current;
    if (!track) return;
    const start = track.scrollLeft > 4;
    const end = track.scrollLeft + track.clientWidth < track.scrollWidth - 4;
    setEdges((previous) =>
      previous.start === start && previous.end === end ? previous : { start, end },
    );
  }, []);

  useEffect(() => {
    const track = trackRef.current;
    if (!track) return;
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(track);
    for (const child of Array.from(track.children)) observer.observe(child);
    track.addEventListener("scroll", measure, { passive: true });
    return () => {
      observer.disconnect();
      track.removeEventListener("scroll", measure);
    };
  }, [measure, children]);

  function scrollByPage(direction: -1 | 1) {
    const track = trackRef.current;
    if (!track) return;
    track.scrollBy({
      left: direction * Math.max(track.clientWidth * 0.8, 240),
      behavior: "smooth",
    });
  }

  const arrow =
    "focus-ring absolute top-1/2 z-10 hidden size-9 -translate-y-1/2 place-items-center rounded-full border border-line bg-raised text-ink shadow-sm transition-[opacity,background-color] duration-fast hover:bg-sunken pointer-fine:grid";

  return (
    <div
      data-slot="horizontal-scroller"
      className={cn("group/scroller relative", bleed && "bleed-gutter", className)}
      {...props}
    >
      <div
        ref={trackRef}
        role="region"
        aria-label={ariaLabel}
        tabIndex={edges.start || edges.end ? 0 : undefined}
        className={cn(
          "focus-ring flex snap-x snap-mandatory scrollbar-none overflow-x-auto overscroll-x-contain rounded-xs py-1 [&>*]:shrink-0 [&>*]:snap-start",
          GAPS[gap],
          bleed && "scroll-px-gutter px-gutter",
          trackClassName,
        )}
        style={{
          maskImage: `linear-gradient(to right, ${edges.start ? "transparent" : "black"}, black 2.5rem, black calc(100% - 2.5rem), ${edges.end ? "transparent" : "black"})`,
        }}
      >
        {children}
      </div>
      {edges.start ? (
        <button
          type="button"
          aria-label="Scroll back"
          onClick={() => scrollByPage(-1)}
          className={cn(arrow, bleed ? "left-(--gutter) -ml-4" : "-left-4")}
        >
          <ChevronLeft aria-hidden className="size-4" />
        </button>
      ) : null}
      {edges.end ? (
        <button
          type="button"
          aria-label="Scroll forward"
          onClick={() => scrollByPage(1)}
          className={cn(arrow, bleed ? "right-(--gutter) -mr-4" : "-right-4")}
        >
          <ChevronRight aria-hidden className="size-4" />
        </button>
      ) : null}
    </div>
  );
}
