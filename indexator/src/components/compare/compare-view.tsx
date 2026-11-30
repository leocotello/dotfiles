import Link from "next/link";
import { Info, Plus } from "lucide-react";

import { assignChartColors, type ChartColor } from "@/components/charts";
import { Button, Disclaimer, EmptyState, Skeleton, SkeletonTable } from "@/components/ui";
import { getViewer } from "@/lib/auth";
import {
  compareIndices,
  getFollowedIndices,
  getIndexDetail,
  getSavedIndices,
  listIndexCards,
} from "@/lib/indices";
import type { IndexCardData, IndexDetail, Viewer } from "@/lib/indices/types";

import { CompareChart } from "./compare-chart";
import { ComparePicker, type PickerIndex } from "./compare-picker";
import { ExposureTable, OverlapSection, StatsTable, type ComparedColumn } from "./compare-tables";
import { MIN_COMPARE, compareHref, parseCompareParams } from "./params";

type Params = Record<string, string | string[] | undefined>;

const SUGGESTION_LIMIT = 8;

function toPickerIndex(card: IndexCardData): PickerIndex {
  return {
    slug: card.slug,
    name: card.name,
    icon: card.icon,
    color: card.color,
    creator: card.creator.displayName,
  };
}

/** Followed and saved indices for a signed-in viewer, editor's picks for everyone else. */
async function loadSuggestions(viewer: Viewer): Promise<PickerIndex[]> {
  if (viewer) {
    const [followed, saved] = await Promise.all([
      getFollowedIndices(viewer.id, { limit: SUGGESTION_LIMIT }),
      getSavedIndices(viewer.id, { limit: SUGGESTION_LIMIT }),
    ]);
    const seen = new Set<string>();
    const mine = [...followed.items, ...saved.items].filter((card) => {
      if (seen.has(card.id) || card.status !== "published") return false;
      seen.add(card.id);
      return true;
    });
    if (mine.length >= 2) return mine.map(toPickerIndex);
  }
  const picks = await listIndexCards({ isEditorPick: true, limit: SUGGESTION_LIMIT }, null);
  return picks.items.map(toPickerIndex);
}

function NotAvailableNotice({ count }: { count: number }) {
  return (
    <p
      role="status"
      className="flex items-start gap-2 rounded-lg bg-sunken px-4 py-3 text-sm text-ink-secondary"
    >
      <Info aria-hidden className="mt-0.5 size-4 shrink-0 text-ink-tertiary" />
      {count === 1
        ? "One index in this link is not available, so it was left out."
        : `${count} indices in this link are not available, so they were left out.`}
    </p>
  );
}

/**
 * The comparison: picker, rebased performance chart, statistics, overlap and sector exposure.
 * Slugs the viewer cannot see are dropped with a notice that does not say whether they exist.
 */
export async function CompareView({ searchParams }: { searchParams: Promise<Params> }) {
  const viewer = await getViewer();
  const { slugs, period, returnType } = parseCompareParams(await searchParams);

  const [comparison, suggestions] = await Promise.all([
    slugs.length ? compareIndices(slugs, viewer, { period: "ALL", returnType }) : null,
    loadSuggestions(viewer),
  ]);
  const compared = comparison?.indices ?? [];
  const currentSlugs = compared.map((index) => index.slug);
  const colors = assignChartColors(currentSlugs);
  const colorOf = (slug: string): ChartColor => colors.get(slug) ?? "muted";

  const picker = (
    <ComparePicker
      current={compared.map((index) => ({
        slug: index.slug,
        name: index.name,
        icon: index.icon,
        color: index.color,
        creator: index.creator.displayName,
        chartColor: colorOf(index.slug),
      }))}
      suggestions={suggestions.filter((item) => !currentSlugs.includes(item.slug))}
      period={period}
      returnType={returnType}
    />
  );
  const notice =
    comparison && comparison.notFound.length > 0 ? (
      <NotAvailableNotice count={comparison.notFound.length} />
    ) : null;

  if (!comparison || compared.length < MIN_COMPARE) {
    const quick = suggestions.filter((item) => !currentSlugs.includes(item.slug)).slice(0, 4);
    return (
      <div className="flex flex-col gap-6">
        {notice}
        {picker}
        <EmptyState
          framed
          title={compared.length === 1 ? "Add one more index" : "Pick indices to compare"}
          body="Choose two to four indices. Their performance is rebased to a common start so you can see how each one moved over the same days."
          action={
            quick.length ? (
              <div className="flex flex-wrap justify-center gap-2">
                {quick.map((item) => (
                  <Button
                    key={item.slug}
                    asChild
                    variant="outline"
                    size="sm"
                    leadingIcon={<Plus aria-hidden />}
                  >
                    <Link href={compareHref([...currentSlugs, item.slug], { period, returnType })}>
                      {item.name}
                    </Link>
                  </Button>
                ))}
              </div>
            ) : (
              <Button asChild variant="outline">
                <Link href="/explore">Explore indices</Link>
              </Button>
            )
          }
        />
      </div>
    );
  }

  const details = await Promise.all(compared.map((index) => getIndexDetail(index.slug, viewer)));
  const detailBySlug = new Map(
    details.flatMap((detail): [string, IndexDetail][] => (detail ? [[detail.slug, detail]] : [])),
  );
  const columns: ComparedColumn[] = compared.map((index) => ({
    index,
    chartColor: colorOf(index.slug),
    detail: detailBySlug.get(index.slug) ?? null,
  }));
  const isDemo = compared.some((index) => index.provenance.isDemo);
  const hasBacktest = compared.some((index) => index.points.some((point) => point.isBacktest));

  return (
    <div className="flex flex-col gap-section">
      <div className="flex flex-col gap-4">
        {notice}
        {picker}
      </div>

      <section aria-labelledby="compare-performance" className="flex flex-col gap-4">
        <h2 id="compare-performance" className="heading-md text-ink">
          Performance
        </h2>
        <CompareChart
          slugs={currentSlugs}
          returnType={returnType}
          initialPeriod={period}
          commonStart={comparison.commonStart}
          asOf={comparison.asOf}
          isDemo={isDemo}
          hasBacktest={hasBacktest}
          series={compared.map((index) => ({
            id: index.slug,
            label: index.name,
            color: colorOf(index.slug),
            liveFrom: index.liveFrom,
            points: index.points,
          }))}
        />
      </section>

      <section aria-labelledby="compare-stats" className="flex flex-col gap-4">
        <h2 id="compare-stats" className="heading-md text-ink">
          Key figures
        </h2>
        <StatsTable columns={columns} returnType={returnType} isDemo={isDemo} />
      </section>

      <section aria-labelledby="compare-overlap" className="flex flex-col gap-4">
        <div className="flex flex-col gap-1">
          <h2 id="compare-overlap" className="heading-md text-ink">
            Overlap
          </h2>
          <p className="text-sm text-pretty text-ink-secondary">
            Companies held by both indices of each pair. Weight overlap is the share of weight the
            two hold in the same companies, using current weights.
          </p>
        </div>
        <OverlapSection columns={columns} overlaps={comparison.overlaps} />
      </section>

      <section aria-labelledby="compare-sectors" className="flex flex-col gap-4">
        <h2 id="compare-sectors" className="heading-md text-ink">
          Sector exposure
        </h2>
        <ExposureTable columns={columns} />
      </section>

      <div className="flex flex-col gap-2">
        {hasBacktest ? <Disclaimer preset="backtest" /> : null}
        <Disclaimer preset="standing" withLink />
      </div>
    </div>
  );
}

export function CompareViewSkeleton() {
  return (
    <div className="flex flex-col gap-section" aria-busy>
      <div className="flex flex-wrap gap-2">
        <Skeleton className="h-11 w-40" />
        <Skeleton className="h-11 w-40" />
        <Skeleton className="h-11 w-32" />
      </div>
      <div className="flex flex-col gap-4">
        <Skeleton className="h-7 w-36" />
        <Skeleton className="h-80 w-full rounded-xl" />
      </div>
      <SkeletonTable rows={6} columns={3} />
    </div>
  );
}
