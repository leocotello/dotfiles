import type { IndexCardData } from "@/lib/indices/types";
import { cn } from "@/lib/utils/cn";

import { asOfLine } from "./as-of";

/** One quiet "Figures as of <date>" line under a list of index cards; nothing without figures. */
export function AsOfNote({
  items,
  className,
}: {
  items: readonly Pick<IndexCardData, "stats">[];
  className?: string;
}) {
  const line = asOfLine(items);
  if (!line) return null;
  return <p className={cn("text-xs text-ink-tertiary", className)}>{line}</p>;
}
