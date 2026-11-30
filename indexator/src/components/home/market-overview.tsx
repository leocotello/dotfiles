import { connection } from "next/server";
import { LineChart } from "lucide-react";

import { Sparkline } from "@/components/charts";
import { Card, DataBadge, Delta, Disclaimer, EmptyState, Skeleton } from "@/components/ui";
import { MARKET_OVERVIEW_BENCHMARK_IDS } from "@/lib/domain/benchmarks";
import { getMarketOverview, type MarketOverview } from "@/lib/market";
import { formatDate, formatNumber } from "@/lib/utils/format";

import { HomeSection } from "./sections";

/** Major benchmarks through their ETF proxies: latest close-to-close move and three months of closes. */
export function MarketOverviewSection({ className }: { className?: string }) {
  return (
    <HomeSection
      id="markets"
      title="Market overview"
      description="Major benchmarks, each tracked through an ETF that follows it."
      what="the market overview"
      fallback={<MarketOverviewSkeleton />}
      className={className}
    >
      <MarketOverviewContent />
    </HomeSection>
  );
}

/** The one-line factual snapshot: "5 of 8 benchmarks rose on Nov 27, 2026, 3 fell." */
export function marketSnapshot(overview: Pick<MarketOverview, "up" | "down" | "flat" | "asOf" | "items">): string {
  const total = overview.up + overview.down + overview.flat;
  const day = overview.asOf ? ` on ${formatDate(overview.asOf, "medium")}` : "";
  const parts = [`${overview.up} of ${total} benchmarks rose${day}`];
  if (overview.down > 0) parts.push(`${overview.down} fell`);
  if (overview.flat > 0) parts.push(`${overview.flat} unchanged`);
  return `${parts.join(", ")}.`;
}

async function MarketOverviewContent() {
  await connection();
  const overview = await getMarketOverview();
  if (overview.items.length === 0) {
    return (
      <EmptyState
        framed
        size="sm"
        icon={<LineChart aria-hidden />}
        title="No market data right now"
        body="Benchmark prices could not be loaded from the data provider. They will show here once they are available."
      />
    );
  }
  return (
    <Card padding="none" className="flex flex-col">
      <div className="border-line flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3">
        <p className="text-ink text-sm font-medium" aria-live="polite">
          {marketSnapshot(overview)}
        </p>
        <span className="flex items-center gap-1.5">
          {overview.provenance.isDemo ? <DataBadge kind="demo" short /> : null}
          <DataBadge kind="price-return" short />
        </span>
      </div>
      <ul className="divide-line flex flex-col divide-y">
        {overview.items.map((item) => (
          <li key={item.id} className="flex min-h-14 items-center gap-3 px-4 py-2.5">
            <div className="flex min-w-0 flex-1 flex-col">
              <span className="text-ink truncate text-sm font-medium">{item.shortName}</span>
              <span className="text-ink-tertiary truncate text-xs">
                via {item.proxy.ticker}
                <span className="sr-only"> (ETF proxy for {item.name})</span>
              </span>
            </div>
            <Sparkline
              values={item.sparkline}
              width={72}
              height={28}
              periodLabel="3 months"
              label={`${item.shortName} via ${item.proxy.ticker}, closes over the last 3 months`}
              className="w-18 shrink-0"
            />
            <div className="flex w-22 shrink-0 flex-col items-end">
              <Delta value={item.change1d} size="sm" />
              <span className="text-ink-tertiary text-xs tabular-nums">
                {formatNumber(item.close)} {item.proxy.currency}
              </span>
            </div>
          </li>
        ))}
      </ul>
      <div className="border-line border-t px-4 py-3">
        <Disclaimer>
          {overview.provenance.isDemo ? "Simulated prices for illustration, not real market data. " : null}
          Each benchmark is shown through an exchange-traded fund that tracks it (ETF proxy): the
          change is the fund&apos;s close-to-close price move
          {overview.asOf ? ` on ${formatDate(overview.asOf, "medium")}` : ""}; the line shows its
          closes over the last three months.
        </Disclaimer>
      </div>
    </Card>
  );
}

function MarketOverviewSkeleton() {
  return (
    <div aria-hidden className="border-line bg-surface flex flex-col rounded-xl border">
      <div className="border-line flex items-center justify-between gap-2 border-b px-4 py-3">
        <Skeleton className="h-4 w-48" />
        <Skeleton className="h-5 w-16" />
      </div>
      <ul className="divide-line flex flex-col divide-y">
        {MARKET_OVERVIEW_BENCHMARK_IDS.map((id) => (
          <li key={id} className="flex min-h-14 items-center gap-3 px-4 py-2.5">
            <div className="flex flex-1 flex-col gap-1.5">
              <Skeleton className="h-3.5 w-24" />
              <Skeleton className="h-3 w-14" />
            </div>
            <Skeleton className="h-7 w-18" />
            <div className="flex w-22 flex-col items-end gap-1.5">
              <Skeleton className="h-3.5 w-14" />
              <Skeleton className="h-3 w-16" />
            </div>
          </li>
        ))}
      </ul>
      <div className="border-line border-t px-4 py-3">
        <Skeleton className="h-3 w-full" />
        <Skeleton className="mt-2 h-3 w-2/3" />
      </div>
    </div>
  );
}
