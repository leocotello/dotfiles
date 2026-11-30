import Link from "next/link";
import { Download, Pencil } from "lucide-react";

import { Button, Card, Skeleton, Stat } from "@/components/ui";
import { can, type PlanId } from "@/lib/billing";
import type { IndexDetail } from "@/lib/indices/types";
import { getIndexViewStats } from "@/lib/social";
import { formatCount } from "@/lib/utils/format";

import { actionPropsOf } from "./index-header";
import { VisibilitySwitch } from "./index-actions";

export interface OwnerPanelProps {
  detail: IndexDetail;
  viewer: { id: string; plan: PlanId };
}

function csvHref(slug: string, kind: "constituents" | "values"): string {
  return `/api/indices/${encodeURIComponent(slug)}/csv?kind=${kind}`;
}

/**
 * What only the creator sees: views, audience counts, exports, and the state of the index
 * (draft, private, public) with what that means.
 */
export async function OwnerPanel({ detail, viewer }: OwnerPanelProps) {
  const views = await getIndexViewStats(detail.id, viewer);
  const isDraft = detail.status === "draft";
  const exportable = can(viewer, "export");
  const { index } = actionPropsOf(detail);

  return (
    <Card padding="none" className="flex flex-col gap-5 p-4 sm:p-5" data-testid="owner-panel">
      <div className="flex flex-col gap-1">
        <h2 id="owner-title" className="heading-md text-ink">
          Your index
        </h2>
        <p className="text-sm text-pretty text-ink-secondary">
          {isDraft
            ? "This is a draft. Only you can see it, and its figures are a backtest of the companies you picked so far. Publish it from the builder when it is ready."
            : detail.visibility === "private"
              ? "This index is private. Only you can open it; anyone else who follows the link gets a not-found page. Its track record keeps building while it is private."
              : "This index is public. Anyone with the link can open it, and it can appear in Explore, in search and on your profile."}
        </p>
      </div>

      {isDraft ? null : (
        <dl className="grid grid-cols-2 gap-x-5 gap-y-4 sm:grid-cols-3 lg:grid-cols-6">
          <Stat
            definition
            size="sm"
            label="Views, 7 days"
            value={formatCount(views?.last7Days ?? 0)}
          />
          <Stat
            definition
            size="sm"
            label="Views, 30 days"
            value={formatCount(views?.last30Days ?? 0)}
          />
          <Stat
            definition
            size="sm"
            label="Followers"
            value={formatCount(detail.counts.followers)}
          />
          <Stat definition size="sm" label="Saves" value={formatCount(detail.counts.saves)} />
          <Stat definition size="sm" label="Likes" value={formatCount(detail.counts.likes)} />
          <Stat definition size="sm" label="Duplicates" value={formatCount(detail.counts.forks)} />
        </dl>
      )}

      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        {isDraft ? (
          <Button asChild leadingIcon={<Pencil aria-hidden />} className="self-start">
            <Link href={`/create?draft=${detail.id}`}>Continue in the builder</Link>
          </Button>
        ) : (
          <div className="max-w-md">
            <VisibilitySwitch index={index} />
          </div>
        )}
        {exportable ? (
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline" size="sm" leadingIcon={<Download aria-hidden />}>
              <a href={csvHref(detail.slug, "constituents")} download>
                Companies (CSV)
              </a>
            </Button>
            <Button asChild variant="outline" size="sm" leadingIcon={<Download aria-hidden />}>
              <a href={csvHref(detail.slug, "values")} download>
                Daily values (CSV)
              </a>
            </Button>
          </div>
        ) : null}
      </div>
      {isDraft ? null : (
        <p className="text-xs text-ink-tertiary">
          Views count each visitor at most once every 30 minutes; your own visits are not counted.
        </p>
      )}
    </Card>
  );
}

export function OwnerPanelSkeleton() {
  return <Skeleton className="h-56 w-full rounded-xl" />;
}
