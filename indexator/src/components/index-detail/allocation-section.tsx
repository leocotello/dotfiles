import {
  AllocationBar,
  ChartFrame,
  ContributionBars,
  DonutChart,
  WeightBars,
} from "@/components/charts";
import { DataBadge, Delta, EmptyState, Stat } from "@/components/ui";
import { roundWeightsForDisplay } from "@/lib/engine";
import type { IndexDetail } from "@/lib/indices/types";
import { formatDate, formatPercent } from "@/lib/utils/format";

import { dailyContributions, topMovers } from "./contributions";

const TOP_CONCENTRATION = 5;
const MOVERS_PER_SIDE = 5;

/**
 * The members the exposures belong to: those of the version in force, which is an earlier one
 * while an edited version waits for its effective date.
 */
function membersInForce(detail: IndexDetail) {
  return detail.inForce?.constituents ?? detail.constituents;
}

/** The exposures are the drifted weights once the version in force has been computed, else the targets. */
function weightBasis(detail: IndexDetail): string {
  return membersInForce(detail).some((row) => row.currentWeight !== null)
    ? `Current weights · as of ${formatDate(detail.performance?.asOf ?? null)}`
    : "Target weights";
}

/**
 * Sector and country donuts, the company weight distribution and the top-5 concentration.
 * Exposures come from the detail DTO (drifted weights once the composition is in force).
 */
export function AllocationSection({ detail }: { detail: IndexDetail }) {
  const { sector, country, company } = detail.exposures;
  if (company.length === 0) {
    return (
      <EmptyState
        framed
        size="sm"
        title="No companies yet"
        body="The allocation appears once the index holds companies."
      />
    );
  }
  const symbols = new Map(membersInForce(detail).map((row) => [row.securityId, row]));
  const topShare = company
    .slice(0, TOP_CONCENTRATION)
    .reduce((sum, slice) => sum + slice.weight, 0);
  const basis = weightBasis(detail);
  // The same largest-remainder rounding as the composition table, so a weight reads the same in both.
  const shown = roundWeightsForDisplay(
    Object.fromEntries(company.map((slice) => [slice.key, slice.weight])),
  );
  const toShares = (slices: typeof sector) =>
    slices.map((slice) => ({ key: slice.key, label: slice.label, value: slice.weight }));

  return (
    <div className="flex flex-col gap-4 lg:gap-5">
      <div className="grid gap-4 md:grid-cols-2 lg:gap-5">
        <ChartFrame title="Sectors" subtitle={basis} as="h3">
          <DonutChart
            label="Sector allocation"
            data={toShares(sector)}
            centerValue={sector.length}
            centerLabel={sector.length === 1 ? "sector" : "sectors"}
          />
        </ChartFrame>
        <ChartFrame title="Countries" subtitle={`${basis}, by headquarters`} as="h3">
          <DonutChart
            label="Country allocation"
            data={toShares(country)}
            centerValue={country.length}
            centerLabel={country.length === 1 ? "country" : "countries"}
          />
        </ChartFrame>
      </div>

      <ChartFrame
        title="Company weights"
        subtitle={basis}
        as="h3"
        actions={
          company.length > TOP_CONCENTRATION ? (
            <Stat
              size="sm"
              align="end"
              label={`Top ${TOP_CONCENTRATION} companies`}
              value={formatPercent(topShare, 1)}
            />
          ) : null
        }
      >
        <div className="flex flex-col gap-5">
          <AllocationBar label="Company weights" data={toShares(company)} showLegend={false} />
          <WeightBars
            label="Weight of each company"
            subMono
            secondaryLabel="1D"
            rows={company.map((slice) => {
              const row = symbols.get(slice.key);
              return {
                key: slice.key,
                label: slice.label,
                sub: row?.ticker,
                value: (shown[slice.key] ?? 0) / 100,
                href: row ? `/stocks/${row.symbol}` : undefined,
                secondary: row ? <Delta value={row.change1d} size="xs" /> : undefined,
              };
            })}
          />
          {company.length > TOP_CONCENTRATION ? (
            <p className="text-sm text-pretty text-ink-secondary">
              {`The ${TOP_CONCENTRATION} largest companies make up ${formatPercent(topShare, 1)} of the index. The higher this share, the more a few names drive its moves.`}
            </p>
          ) : null}
        </div>
      </ChartFrame>
    </div>
  );
}

/**
 * The latest trading day's top contributors and detractors. Rendered only when the drifted
 * weights and one-day changes allow an honest attribution; `null` otherwise.
 */
export function MoversSection({ detail }: { detail: IndexDetail }) {
  if (detail.compositionPending || !detail.hasTrackRecord) return null;
  const contributions = dailyContributions(
    detail.constituents.map((row) => ({
      id: row.securityId,
      currentWeight: row.currentWeight,
      change1d: row.change1d,
    })),
  );
  const { contributors, detractors } = topMovers(contributions, MOVERS_PER_SIDE);
  if (contributors.length + detractors.length === 0) return null;
  const rows = new Map(detail.constituents.map((row) => [row.securityId, row]));
  const toRow = (item: { id: string; value: number }) => ({
    key: item.id,
    label: rows.get(item.id)?.company.name ?? item.id,
    sub: rows.get(item.id)?.ticker,
    value: item.value,
  });
  const asOf = detail.performance?.asOf ?? null;

  return (
    <ChartFrame
      title="What moved it"
      subtitle={`Contribution to the price move on ${formatDate(asOf)}`}
      as="h3"
      caption={
        <>
          {detail.provenance.isDemo ? <DataBadge kind="demo" size="sm" /> : null}
          <DataBadge kind="price-return" size="sm" />
          <span>Each company&rsquo;s weight at the open times its one-day price change.</span>
        </>
      }
    >
      <div className="grid gap-6 md:grid-cols-2">
        <div className="flex flex-col gap-2">
          <h4 className="text-sm font-medium text-ink-secondary">Top contributors</h4>
          {contributors.length > 0 ? (
            <ContributionBars
              label="Top contributors to the one-day move"
              rows={contributors.map(toRow)}
              subMono
            />
          ) : (
            <p className="text-sm text-ink-tertiary">No company rose on this day.</p>
          )}
        </div>
        <div className="flex flex-col gap-2">
          <h4 className="text-sm font-medium text-ink-secondary">Top detractors</h4>
          {detractors.length > 0 ? (
            <ContributionBars
              label="Top detractors from the one-day move"
              rows={detractors.map(toRow)}
              sort="none"
              subMono
            />
          ) : (
            <p className="text-sm text-ink-tertiary">No company fell on this day.</p>
          )}
        </div>
      </div>
    </ChartFrame>
  );
}
