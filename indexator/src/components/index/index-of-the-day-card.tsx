import { Badge } from "@/components/ui";
import type { IndexOfTheDay } from "@/lib/social/types";
import { formatDate } from "@/lib/utils/format";

import { IndexCard, IndexCardSkeleton } from "./index-card";

const SOURCE_LABELS = { editorial: "Editorial pick", community: "Community pick" } as const;

export interface IndexOfTheDayCardProps {
  pick: IndexOfTheDay;
  signedIn?: boolean;
  /** Shown when the stored pick has no blurb (e.g. the index thesis). */
  fallbackExcerpt?: string | null;
  className?: string;
}

/**
 * The feature card with the date, the stored blurb and where the pick came from ("Editorial
 * pick" or "Community pick" — the latter is chosen by engagement, never by returns).
 */
export function IndexOfTheDayCard({
  pick,
  signedIn,
  fallbackExcerpt,
  className,
}: IndexOfTheDayCardProps) {
  return (
    <IndexCard
      variant="feature"
      index={pick.index}
      signedIn={signedIn}
      excerpt={pick.blurb ?? fallbackExcerpt}
      className={className}
      eyebrow={
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="eyebrow text-ink">Index of the Day</span>
          <time dateTime={pick.date} className="text-ink-tertiary">
            {formatDate(pick.date, "medium")}
          </time>
          <Badge variant={pick.source === "editorial" ? "accent" : "neutral"} size="sm">
            {SOURCE_LABELS[pick.source]}
          </Badge>
        </span>
      }
    />
  );
}

export function IndexOfTheDayCardSkeleton({ className }: { className?: string }) {
  return <IndexCardSkeleton variant="feature" className={className} />;
}
