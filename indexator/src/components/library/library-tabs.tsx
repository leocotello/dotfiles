"use client";

import { useEffect, useRef } from "react";

import { LinkTabs, type LinkTabsProps } from "@/components/ui";

/**
 * The library's tab strip. On a phone the six tabs scroll sideways, so a link straight to a later
 * tab (Saved, Collections) brings the active one into view instead of leaving it off-screen.
 */
export function LibraryTabs({ active, ...props }: LinkTabsProps & { active: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current
      ?.querySelector('[aria-current="page"]')
      ?.scrollIntoView({ inline: "nearest", block: "nearest" });
  }, [active]);
  return (
    <div ref={ref} className="min-w-0">
      <LinkTabs {...props} />
    </div>
  );
}
