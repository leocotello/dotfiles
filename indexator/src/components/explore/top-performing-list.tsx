import { Sparkline } from "@/components/charts";
import { IndexCover, includesBacktest, indexHref } from "@/components/index";
import { CardLink, DataBadge, Delta } from "@/components/ui";
import type { PeriodKey } from "@/lib/engine";
import type { IndexCardData } from "@/lib/indices/types";

import { foreignCurrency, rankingCaption, sinceLabel } from "./as-of";

/**
 * The compact "Top performing" ranking of /explore. Every figure is a total return in its index's
 * own currency, so the caption states period, as-of date and currency, and each row names what
 * only it carries: a non-USD currency, its start date for a since-start ranking, and Backtest
 * when its figure includes values from before publication.
 */
export function TopPerformingList({
  items,
  period,
}: {
  items: readonly IndexCardData[];
  period: PeriodKey;
}) {
  const demo = items.some((item) => item.provenance.isDemo);
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2 px-1">
        <p className="text-xs text-ink-tertiary">{rankingCaption(period, items)}</p>
        {demo ? <DataBadge kind="demo" short size="sm" /> : null}
      </div>
      <ol className="divide-y divide-line rounded-xl border border-line bg-surface">
        {items.map((index, i) => {
          const currency = foreignCurrency(index.currency);
          const since = period === "ALL" ? sinceLabel(index.effectiveStart) : null;
          return (
            <li
              key={index.id}
              data-index-color={index.color}
              className="relative flex min-w-0 items-center gap-3 px-3 py-3 transition-colors duration-fast first:rounded-t-xl last:rounded-b-xl hover:bg-sunken has-[a:focus-visible]:outline-2 has-[a:focus-visible]:outline-focus sm:px-4"
            >
              <span className="w-6 shrink-0 text-right text-sm text-ink-tertiary tabular-nums">
                {i + 1}
              </span>
              <IndexCover icon={index.icon} color={index.color} size="sm" />
              <div className="min-w-0 flex-1">
                <h3 className="truncate text-base font-medium text-ink">
                  <CardLink href={indexHref(index)} className="after:rounded-none">
                    {index.name}
                  </CardLink>
                </h3>
                <p className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-ink-tertiary">
                  <span className="truncate">{index.creator.displayName}</span>
                  {since ? (
                    <>
                      <span aria-hidden>·</span>
                      <span className="whitespace-nowrap">{since}</span>
                    </>
                  ) : null}
                  {includesBacktest(index) ? (
                    <DataBadge kind="backtest" short size="sm" className="relative z-10" />
                  ) : null}
                </p>
              </div>
              {index.stats ? (
                <>
                  <Sparkline
                    values={index.sparkline}
                    width={72}
                    height={24}
                    decorative
                    className="hidden w-18 shrink-0 sm:block"
                  />
                  <div className="flex w-20 shrink-0 flex-col items-end">
                    <Delta value={index.stats.periodReturn} size="sm" className="justify-end" />
                    {currency ? (
                      <span className="text-2xs text-ink-tertiary" title={`In ${currency}`}>
                        {currency}
                      </span>
                    ) : null}
                  </div>
                </>
              ) : (
                <span className="shrink-0 text-xs text-ink-tertiary">No track record yet</span>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
