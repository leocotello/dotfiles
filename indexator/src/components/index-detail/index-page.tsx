import Link from "next/link";
import { notFound } from "next/navigation";
import { LineChart, ListChecks } from "lucide-react";
import { Suspense } from "react";

import { IndexCarousel, IndexCarouselSkeleton } from "@/components/index";
import { PageSection } from "@/components/layout";
import {
  Button,
  Card,
  DataBadge,
  Disclaimer,
  EmptyState,
  SectionHeader,
  Skeleton,
  SkeletonTable,
  SkeletonText,
  Stat,
} from "@/components/ui";
import { getCurrentUser } from "@/lib/auth";
import { getExchange } from "@/lib/domain/exchanges";
import { getIndexDetail } from "@/lib/indices";
import type { IndexDetail } from "@/lib/indices/types";
import { isFollowingUser, listComments } from "@/lib/social";
import type { UserSummary } from "@/lib/social/types";
import { formatCount, formatDate } from "@/lib/utils/format";

import { AboutSection } from "./about-section";
import { AllocationSection, MoversSection } from "./allocation-section";
import { loadChartPayload } from "./chart-data";
import { chartDataKey, parseChartState, type ChartDefaults } from "./chart-payload";
import { Comments } from "./comments";
import { CompositionTable, type CompositionRow } from "./composition-table";
import { IndexActions } from "./index-actions";
import { actionPropsOf, IndexHeader } from "./index-header";
import { OwnerPanel, OwnerPanelSkeleton } from "./owner-panel";
import { PerformancePanel } from "./performance-panel";
import { dominantTimeZone } from "./session-zone";
import { ViewRecorder } from "./view-recorder";

type SearchParams = Record<string, string | string[] | undefined>;

export interface IndexPageProps {
  params: Promise<{ slug: string }>;
  searchParams: Promise<SearchParams>;
}

function Section({
  id,
  title,
  description,
  actions,
  children,
}: {
  id: string;
  title: string;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <PageSection id={id} aria-labelledby={`${id}-title`} className="scroll-mt-24">
      <SectionHeader
        title={title}
        headingId={`${id}-title`}
        description={description}
        actions={actions}
      />
      {children}
    </PageSection>
  );
}

/** The intraday axis's zone: the exchange time zone carrying the most weight. */
function sessionTimeZone(detail: IndexDetail): string {
  return dominantTimeZone(
    detail.exposures.company.map((slice) => ({
      weight: slice.weight,
      timeZone:
        getExchange(
          (detail.inForce?.constituents ?? detail.constituents).find(
            (row) => row.securityId === slice.key,
          )?.exchange.mic ?? "",
        )?.timezone ?? null,
    })),
  );
}

function compositionRows(detail: IndexDetail): CompositionRow[] {
  return detail.constituents.map((row) => ({
    id: row.securityId,
    symbol: row.symbol,
    ticker: row.ticker,
    name: row.company.name,
    exchangeCode: row.exchange.code,
    exchangeName: row.exchange.name,
    sector: row.sector,
    industry: row.industry,
    countryName: row.countryName,
    currency: row.currency,
    isActive: row.isActive,
    targetWeight: row.targetWeight,
    currentWeight: row.currentWeight,
    price: row.price,
    change1d: row.change1d,
    marketCap: row.marketCap,
    marketCapInIndexCurrency: row.marketCapInIndexCurrency,
    rationale: row.rationale,
    evidence: row.evidence,
  }));
}

function toSummary(user: NonNullable<Awaited<ReturnType<typeof getCurrentUser>>>): UserSummary {
  return {
    id: user.id,
    username: user.username,
    displayName: user.displayName,
    avatarColor: user.avatarColor,
    avatarUrl: user.avatarUrl,
    isEditorial: user.isEditorial,
    isSample: user.isSample,
  };
}

/* ------------------------------------ regions ------------------------------------ */

async function PerformanceRegion({
  detail,
  searchParams,
  viewerId,
}: {
  detail: IndexDetail;
  searchParams: Promise<SearchParams>;
  viewerId: string | null;
}) {
  if (!detail.hasTrackRecord || !detail.performance) {
    return (
      <EmptyState
        framed
        icon={<LineChart aria-hidden />}
        title="No track record yet"
        body={
          detail.trackRecordReason ??
          "There is not enough price history to calculate this index yet. Figures appear once there is."
        }
        action={
          detail.viewer.isOwner ? (
            <Button asChild variant="outline">
              <Link
                href={
                  detail.status === "draft"
                    ? `/create?draft=${detail.id}`
                    : `/i/${detail.slug}/edit`
                }
              >
                Review the companies
              </Link>
            </Button>
          ) : (
            <Button asChild variant="outline">
              <Link href="/about/methodology">How indices are calculated</Link>
            </Button>
          )
        }
      />
    );
  }

  const defaults: ChartDefaults = {
    returnType: detail.defaultReturnType,
    hasBenchmark: detail.benchmark !== null,
  };
  const query = await searchParams;
  const state = parseChartState((name) => query[name], defaults);
  const initialChart = await loadChartPayload(
    detail.slug,
    viewerId ? { id: viewerId } : null,
    state,
  );
  if (!initialChart) notFound();

  return (
    <PerformancePanel
      slug={detail.slug}
      name={detail.name}
      currency={detail.currency}
      baseValue={detail.baseValue}
      performance={detail.performance}
      benchmark={detail.benchmark}
      defaults={defaults}
      initialChart={initialChart}
      initialKey={chartDataKey(state)}
      timeZone={sessionTimeZone(detail)}
    />
  );
}

async function CommentsRegion({
  detail,
  viewer,
  now,
}: {
  detail: IndexDetail;
  viewer: UserSummary | null;
  now: Date;
}) {
  const page = await listComments(detail.id, viewer ? { id: viewer.id } : null);
  if (!page) notFound();
  return <Comments indexId={detail.id} initialPage={page} viewer={viewer} now={now} />;
}

function CommentsSkeleton() {
  return (
    <div className="flex flex-col gap-5">
      <Skeleton className="h-16 w-full rounded-xl" />
      {Array.from({ length: 3 }, (_, i) => (
        <div key={i} className="flex gap-3">
          <Skeleton className="size-8 shrink-0 rounded-full" />
          <SkeletonText lines={2} className="flex-1" />
        </div>
      ))}
    </div>
  );
}

function EligibilityNote({ detail }: { detail: IndexDetail }) {
  const rule = detail.eligibility;
  if (!rule) return null;
  return (
    <Card tone="sunken" padding="sm" className="flex flex-col gap-1.5">
      <p className="flex items-center gap-2 text-sm font-medium text-ink">
        <ListChecks aria-hidden className="size-4 shrink-0 text-ink-tertiary" />
        Membership rule
      </p>
      <p className="max-w-prose text-sm text-pretty whitespace-pre-line text-ink">
        {rule.criteria}
      </p>
      {rule.caveat ? (
        <p className="max-w-prose text-sm text-pretty whitespace-pre-line text-ink-secondary">
          {rule.caveat}
        </p>
      ) : null}
      <p className="text-xs text-ink-tertiary">
        {`Checked against the rule on ${formatDate(rule.asOf)}.${rule.evidenceRequired ? " Each company cites its evidence: open a row to see it." : ""}`}
      </p>
    </Card>
  );
}

/* ------------------------------------- page -------------------------------------- */

/**
 * The index page for the session's viewer. Not visible (missing, private, someone else's draft)
 * answers `notFound()`, so a hidden index is indistinguishable from a missing one.
 */
export async function IndexPage({ params, searchParams }: IndexPageProps) {
  const { slug } = await params;
  const user = await getCurrentUser();
  const viewer = user ? { id: user.id } : null;
  const detail = await getIndexDetail(slug, viewer);
  if (!detail) notFound();

  const now = new Date();
  const followingCreator =
    viewer && !detail.viewer.isOwner ? await isFollowingUser(viewer, detail.creator.id) : false;
  const count = detail.constituents.length;
  const asOf = detail.performance?.asOf ?? null;

  return (
    <div className="flex flex-col gap-section">
      {detail.viewer.isOwner ? null : <ViewRecorder indexId={detail.id} />}

      <IndexHeader detail={detail} followingCreator={followingCreator} />

      {detail.viewer.isOwner && user ? (
        <section aria-labelledby="owner-title">
          <Suspense fallback={<OwnerPanelSkeleton />}>
            <OwnerPanel detail={detail} viewer={{ id: user.id, plan: user.plan }} />
          </Suspense>
        </section>
      ) : null}

      <Section id="performance" title="Performance">
        <Suspense fallback={<PerformanceSkeleton />}>
          <PerformanceRegion
            detail={detail}
            searchParams={searchParams}
            viewerId={viewer?.id ?? null}
          />
        </Suspense>
      </Section>

      <Section
        id="composition"
        title="Composition"
        description={
          detail.compositionPending
            ? `${formatCount(count)} companies from ${formatDate(detail.compositionEffectiveFrom)}. Until then the previous composition is calculated.`
            : `${formatCount(count)} ${count === 1 ? "company" : "companies"}${asOf ? `, prices as of ${formatDate(asOf)}` : ""}. Open a row for the creator's reasoning.`
        }
        actions={detail.provenance.isDemo ? <DataBadge kind="demo" size="sm" /> : undefined}
      >
        <EligibilityNote detail={detail} />
        {count > 0 ? (
          <CompositionTable
            rows={compositionRows(detail)}
            pending={detail.compositionPending}
            evidenceRequired={detail.eligibility?.evidenceRequired ?? false}
            currency={detail.currency}
          />
        ) : (
          <EmptyState
            framed
            title="No companies yet"
            body="This index does not hold any companies yet."
            action={
              detail.viewer.isOwner ? (
                <Button asChild>
                  <Link href={`/create?draft=${detail.id}`}>Add companies</Link>
                </Button>
              ) : undefined
            }
          />
        )}
        <p className="text-xs text-pretty text-ink-tertiary">
          Prices are in each company&rsquo;s trading currency; market capitalisation is in the same
          currency and sorts by its value in {detail.currency}. Price, change and market cap are{" "}
          {detail.provenance.isDemo ? "simulated demo data" : `from ${detail.provenance.source}`}.
        </p>
      </Section>

      <Section
        id="allocation"
        title="Allocation"
        description="Where the index's weight sits by sector, country and company."
      >
        <AllocationSection detail={detail} />
        <MoversSection detail={detail} />
      </Section>

      <Section id="about" title="About this index">
        <AboutSection detail={detail} />
      </Section>

      <Section
        id="community"
        title="Community"
        description={`${formatCount(detail.counts.comments)} ${detail.counts.comments === 1 ? "comment" : "comments"}`}
      >
        <dl
          data-testid="community-counts"
          className="grid grid-cols-2 gap-4 rounded-xl border border-line p-4 sm:grid-cols-4"
        >
          <Stat definition size="sm" label="Likes" value={formatCount(detail.counts.likes)} />
          <Stat
            definition
            size="sm"
            label="Followers"
            value={formatCount(detail.counts.followers)}
          />
          <Stat definition size="sm" label="Saves" value={formatCount(detail.counts.saves)} />
          <Stat definition size="sm" label="Duplicates" value={formatCount(detail.counts.forks)} />
        </dl>
        {detail.status === "draft" ? (
          <p className="text-sm text-ink-secondary">Comments open once the index is published.</p>
        ) : (
          <Suspense fallback={<CommentsSkeleton />}>
            <CommentsRegion detail={detail} viewer={user ? toSummary(user) : null} now={now} />
          </Suspense>
        )}
      </Section>

      <Section
        id="similar"
        title="Similar indices"
        description="Other ideas in the same category or holding the same companies."
      >
        <IndexCarousel
          items={detail.similar}
          signedIn={detail.viewer.isSignedIn}
          aria-label="Similar indices"
          empty={
            <EmptyState
              framed
              size="sm"
              title="Nothing similar yet"
              body="No other public index shares this category or these companies yet."
              action={
                <Button asChild variant="outline">
                  <Link href={`/explore/${detail.category}`}>Browse the category</Link>
                </Button>
              }
            />
          }
        />
      </Section>

      <Disclaimer preset="standing" withLink />

      {/* Hidden while the on-screen keyboard is up (a text field has focus), so it never covers
          the comment being typed. */}
      <div
        data-keyboard-hide
        className="sticky bottom-chrome z-sticky bleed-gutter border-t border-line bg-paper px-gutter py-2.5 lg:hidden"
      >
        <IndexActions {...actionPropsOf(detail)} layout="bar" />
      </div>
    </div>
  );
}

/* ----------------------------------- skeletons ----------------------------------- */

function PerformanceSkeleton() {
  return (
    <div className="flex flex-col gap-6" role="status" aria-label="Loading performance">
      <div className="flex flex-col gap-2">
        <Skeleton className="h-4 w-32" />
        <Skeleton className="h-9 w-48" />
        <Skeleton className="h-3 w-64" />
      </div>
      <div className="grid grid-cols-3 gap-4 xl:grid-cols-6">
        {Array.from({ length: 6 }, (_, i) => (
          <Skeleton key={i} className="h-10" />
        ))}
      </div>
      <Skeleton className="h-80 w-full rounded-xl" />
    </div>
  );
}

/** The page's loading state: the same footprint as the header, performance and composition. */
export function IndexPageSkeleton() {
  return (
    <div className="flex flex-col gap-section" role="status" aria-label="Loading index">
      <div className="flex flex-col gap-5">
        <div className="flex items-start gap-4">
          <Skeleton className="size-14 shrink-0 rounded-xl lg:size-20" />
          <div className="flex flex-1 flex-col gap-2">
            <Skeleton className="h-4 w-40" />
            <Skeleton className="h-10 w-3/4" />
          </div>
        </div>
        <SkeletonText lines={2} className="max-w-3xl" />
        <Skeleton className="h-8 w-56" />
      </div>
      <PerformanceSkeleton />
      <SkeletonTable rows={8} columns={4} />
      <IndexCarouselSkeleton />
    </div>
  );
}
