import { Lock, PencilLine, Star } from "lucide-react";

import { Badge, DataBadge } from "@/components/ui";
import type { IndexCardData } from "@/lib/indices/types";
import { cn } from "@/lib/utils/cn";

import { includesBacktest } from "./links";

type BadgeSource = Pick<
  IndexCardData,
  | "isExample"
  | "isEditorPick"
  | "visibility"
  | "status"
  | "provenance"
  | "liveFrom"
  | "effectiveStart"
  | "stats"
>;

/** Whether `IndexStatusBadges` would render anything. */
export function hasStatusBadges(index: BadgeSource): boolean {
  return (
    index.isExample ||
    index.isEditorPick ||
    index.visibility === "private" ||
    index.status === "draft"
  );
}

/**
 * Draft, Private, Example and Editor's pick. On a clickable card pass `className="relative z-10"`
 * so the Example explanation stays tappable above the card link.
 */
export function IndexStatusBadges({
  index,
  size = "sm",
  className,
}: {
  index: BadgeSource;
  size?: "sm" | "md";
  className?: string;
}) {
  if (!hasStatusBadges(index)) return null;
  return (
    <div className={cn("flex flex-wrap items-center gap-1.5", className)}>
      {index.status === "draft" ? (
        <Badge variant="warning" size={size} icon={<PencilLine aria-hidden />}>
          Draft
        </Badge>
      ) : index.visibility === "private" ? (
        <Badge variant="outline" size={size} icon={<Lock aria-hidden />}>
          Private
        </Badge>
      ) : null}
      {index.isEditorPick ? (
        <Badge variant="accent" size={size} icon={<Star aria-hidden />}>
          Editor&rsquo;s pick
        </Badge>
      ) : null}
      {index.isExample ? <DataBadge kind="example" size={size} /> : null}
    </div>
  );
}

/**
 * The context every figure on a card needs: Demo (when the provider is the demo one), Backtest
 * (when the history includes values from before publication) and TR. Each one opens its
 * explanation, so place them with `relative z-10` on clickable cards.
 */
export function IndexDataBadges({
  index,
  short = true,
  size = "sm",
  withReturnType = true,
  className,
}: {
  index: BadgeSource;
  short?: boolean;
  size?: "sm" | "md";
  withReturnType?: boolean;
  className?: string;
}) {
  if (!index.stats) return null;
  const demo = index.provenance.isDemo;
  const backtest = includesBacktest(index);
  if (!demo && !backtest && !withReturnType) return null;
  return (
    <div className={cn("flex flex-wrap items-center gap-1.5", className)}>
      {demo ? <DataBadge kind="demo" short={short} size={size} /> : null}
      {backtest ? <DataBadge kind="backtest" short={short} size={size} /> : null}
      {withReturnType ? <DataBadge kind="total-return" short size={size} /> : null}
    </div>
  );
}
