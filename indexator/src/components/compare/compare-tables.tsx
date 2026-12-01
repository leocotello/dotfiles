import Link from "next/link";

import { chartColorVar, chartLineColorVar, type ChartColor } from "@/components/charts";
import { DataBadge, Delta, EmptyState } from "@/components/ui";
import { PERIOD_LABELS } from "@/lib/domain/methodology";
import type { PeriodKey, ReturnType } from "@/lib/engine/types";
import type { ComparedIndex, IndexComparison, IndexDetail } from "@/lib/indices/types";
import { cn } from "@/lib/utils/cn";
import {
  EMPTY_VALUE,
  formatDate,
  formatPercent,
  formatWeight,
  pluralize,
} from "@/lib/utils/format";

import { alignExposures, sharedHoldings, type HoldingRef } from "./params";

export interface ComparedColumn {
  index: ComparedIndex;
  chartColor: ChartColor;
  /** Composition and exposures; `null` if it could not be loaded. */
  detail: IndexDetail | null;
}

const RETURN_ROWS: readonly PeriodKey[] = ["1M", "3M", "YTD", "1Y", "5Y", "ALL"];

function Swatch({ color }: { color: ChartColor }) {
  return (
    <span
      aria-hidden
      className="inline-block size-2.5 shrink-0 rounded-full"
      style={{ background: chartLineColorVar(color) }}
    />
  );
}

/**
 * A table from `sm` up, scrolling sideways inside its own frame when it is still too wide (never
 * the page). Phones get the `MetricList` of the same figures instead.
 */
function TableScroller({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div
      role="region"
      aria-label={label}
      tabIndex={0}
      className="relative hidden overflow-x-auto rounded-xl border border-line bg-surface focus-ring sm:block"
    >
      {children}
    </div>
  );
}

const cellClass = "px-4 py-3 text-right tabular-nums whitespace-nowrap";
const headClass =
  "bg-surface sticky left-0 z-10 px-4 py-3 text-left font-normal text-ink-secondary whitespace-nowrap";

/** Whether the compared indices are not all in one currency (each figure then names its own). */
function mixedCurrencies(columns: readonly ComparedColumn[]): boolean {
  return new Set(columns.map((column) => column.index.currency)).size > 1;
}

function ColumnHeads({
  columns,
  withCurrency = false,
}: {
  columns: readonly ComparedColumn[];
  withCurrency?: boolean;
}) {
  return (
    <tr className="border-b border-line">
      <th scope="col" className={cn(headClass, "eyebrow text-ink-tertiary")}>
        <span className="sr-only">Figure</span>
      </th>
      {columns.map(({ index, chartColor }) => (
        <th key={index.slug} scope="col" className="min-w-36 px-4 py-3 text-right align-bottom">
          <span className="inline-flex max-w-48 items-center justify-end gap-2">
            <Swatch color={chartColor} />
            <Link
              href={`/i/${index.slug}`}
              className="line-clamp-2 link rounded-sm text-left text-sm font-medium text-ink focus-ring"
            >
              {index.name}
            </Link>
          </span>
          {withCurrency ? (
            <span className="block text-xs font-normal text-ink-tertiary">In {index.currency}</span>
          ) : null}
        </th>
      ))}
    </tr>
  );
}

interface MetricRow {
  key: string;
  label: string;
  /** One value per column, in column order. */
  values: readonly React.ReactNode[];
  /** A figure computed in each index's own currency (returns, risk). */
  inCurrency?: boolean;
  /** A sentence rather than a figure: shown under the index name instead of beside it. */
  stacked?: boolean;
}

/**
 * The phone layout of a comparison table: one block per figure listing the indices underneath
 * each other, so a whole row reads without scrolling sideways. Indices are keyed by their chart
 * colour and named in full; `withCurrency` names each figure's currency.
 */
function MetricList({
  label,
  columns,
  rows,
  withCurrency = false,
}: {
  label: string;
  columns: readonly ComparedColumn[];
  rows: readonly MetricRow[];
  withCurrency?: boolean;
}) {
  return (
    <dl aria-label={label} className="flex flex-col gap-3 sm:hidden">
      {rows.map((row) => (
        <div key={row.key} className="rounded-xl border border-line bg-surface px-4 py-3">
          <dt className="eyebrow text-ink-tertiary">{row.label}</dt>
          {columns.map(({ index, chartColor }, i) => (
            <dd
              key={index.slug}
              className={cn(
                "mt-2 flex min-w-0 items-center gap-2 text-sm",
                row.stacked && "flex-wrap",
              )}
            >
              <Swatch color={chartColor} />
              <span className="min-w-0 flex-1 truncate text-ink-secondary">{index.name}</span>
              <span
                className={cn(
                  "text-ink tabular-nums",
                  row.stacked ? "w-full pl-5" : "max-w-[60%] shrink-0 text-right",
                )}
              >
                {row.values[i]}
              </span>
              {withCurrency && row.inCurrency ? (
                <span className="w-8 shrink-0 text-right text-2xs text-ink-tertiary">
                  {index.currency}
                </span>
              ) : null}
            </dd>
          ))}
        </div>
      ))}
    </dl>
  );
}

function trackRecord(index: ComparedIndex): string {
  if (index.liveFrom === null) return "Backtest only (not published)";
  if (index.effectiveStart && index.effectiveStart < index.liveFrom) {
    return `Backtest, then live since ${formatDate(index.liveFrom)}`;
  }
  return `Live since ${formatDate(index.liveFrom)}`;
}

/** Returns per period, risk, size, start and track record for every compared index. */
export function StatsTable({
  columns,
  returnType,
  isDemo,
}: {
  columns: readonly ComparedColumn[];
  returnType: ReturnType;
  isDemo: boolean;
}) {
  const rows: {
    label: string;
    render: (index: ComparedIndex) => React.ReactNode;
    inCurrency?: boolean;
    stacked?: boolean;
  }[] = [
    ...RETURN_ROWS.map((period) => ({
      label: `Return, ${PERIOD_LABELS[period].long.toLowerCase()}`,
      inCurrency: true,
      render: (index: ComparedIndex) => <Delta value={index.stats?.returns[period] ?? null} />,
    })),
    {
      label: "Volatility (annualised)",
      inCurrency: true,
      render: (index) => formatPercent(index.stats?.annualizedVolatility ?? null),
    },
    {
      label: "Max drawdown",
      inCurrency: true,
      render: (index) => formatPercent(index.stats?.maxDrawdown ?? null),
    },
    { label: "Companies", render: (index) => String(index.constituentsCount) },
    { label: "Start date", render: (index) => formatDate(index.effectiveStart) },
    {
      label: "Track record",
      stacked: true,
      render: (index) => <span className="whitespace-normal">{trackRecord(index)}</span>,
    },
    { label: "Currency", render: (index) => index.currency },
    { label: "Creator", render: (index) => index.creator.displayName },
  ];

  const withCurrency = mixedCurrencies(columns);
  const metricRows: MetricRow[] = rows.map((row) => ({
    key: row.label,
    label: row.label,
    values: columns.map(({ index }) => row.render(index)),
    inCurrency: row.inCurrency,
    stacked: row.stacked,
  }));

  return (
    <div className="flex flex-col gap-2">
      <MetricList
        label="Key figures by index"
        columns={columns}
        rows={withCurrency ? metricRows.filter((row) => row.key !== "Currency") : metricRows}
        withCurrency={withCurrency}
      />
      <TableScroller label="Key figures by index">
        <table className="w-full text-sm">
          <caption className="sr-only">
            Key figures of the compared indices, {returnType === "total" ? "total" : "price"} return
          </caption>
          <thead>
            <ColumnHeads columns={columns} withCurrency={withCurrency} />
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.label} className="border-b border-line last:border-b-0">
                <th scope="row" className={headClass}>
                  {row.label}
                </th>
                {columns.map(({ index }) => (
                  <td key={index.slug} className={cn(cellClass, "text-ink")}>
                    {row.render(index)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </TableScroller>
      <div className="flex flex-wrap items-center gap-1.5">
        <DataBadge kind={returnType === "total" ? "total-return" : "price-return"} size="sm" />
        {isDemo ? <DataBadge kind="demo" size="sm" /> : null}
        <span className="text-xs text-ink-tertiary">
          Returns over each index’s whole history, including any backtest
          {withCurrency ? ", each in its own index currency" : ""}. “{EMPTY_VALUE}” means the
          history is shorter than the period.
        </span>
      </div>
    </div>
  );
}

function holdingsOf(detail: IndexDetail | null): HoldingRef[] {
  if (!detail) return [];
  return detail.constituents.map((row) => ({
    securityId: row.securityId,
    symbol: row.symbol,
    name: row.company.name,
    weight: row.currentWeight ?? row.targetWeight,
  }));
}

/** One block per pair: shared companies, weight overlap and the list of shared companies. */
export function OverlapSection({
  columns,
  overlaps,
}: {
  columns: readonly ComparedColumn[];
  overlaps: IndexComparison["overlaps"];
}) {
  const bySlug = new Map(columns.map((column) => [column.index.slug, column]));
  return (
    <ul className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      {overlaps.map((pair) => {
        const a = bySlug.get(pair.a);
        const b = bySlug.get(pair.b);
        if (!a || !b) return null;
        const shared = sharedHoldings(holdingsOf(a.detail), holdingsOf(b.detail));
        return (
          <li
            key={`${pair.a}:${pair.b}`}
            className="flex min-w-0 flex-col gap-3 rounded-xl border border-line bg-surface p-4"
            data-testid="overlap-pair"
          >
            <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-medium text-ink">
              <Swatch color={a.chartColor} />
              <span className="min-w-0">{a.index.name}</span>
              <span className="font-normal text-ink-tertiary">and</span>
              <Swatch color={b.chartColor} />
              <span className="min-w-0">{b.index.name}</span>
            </p>
            <div className="flex flex-wrap gap-x-6 gap-y-2">
              <p className="flex flex-col">
                <span className="eyebrow text-ink-tertiary">Shared companies</span>
                <span className="text-xl font-semibold text-ink tabular-nums">
                  {pair.sharedConstituents}
                </span>
              </p>
              <p className="flex flex-col">
                <span className="eyebrow text-ink-tertiary">Weight overlap</span>
                <span className="text-xl font-semibold text-ink tabular-nums">
                  {formatPercent(pair.overlap, 1)}
                </span>
              </p>
            </div>
            {shared.length > 0 ? (
              <details open={overlaps.length === 1} className="group">
                <summary className="hit-area w-fit cursor-pointer rounded-sm text-sm font-medium text-accent-ink focus-ring">
                  {shared.length === 1
                    ? "Show the shared company"
                    : `Show the ${shared.length} shared companies`}
                </summary>
                <table className="mt-3 w-full text-sm">
                  <caption className="sr-only">
                    Companies in both {a.index.name} and {b.index.name}, with their weight in each
                  </caption>
                  <thead>
                    <tr className="border-b border-line text-xs text-ink-tertiary">
                      <th scope="col" className="py-2 pr-3 text-left font-normal">
                        Company
                      </th>
                      <th scope="col" className="py-2 pl-3 text-right font-normal">
                        <span className="sr-only">Weight in {a.index.name}</span>
                        <Swatch color={a.chartColor} />
                      </th>
                      <th scope="col" className="py-2 pl-3 text-right font-normal">
                        <span className="sr-only">Weight in {b.index.name}</span>
                        <Swatch color={b.chartColor} />
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {shared.map((holding) => (
                      <tr key={holding.securityId} className="border-b border-line last:border-b-0">
                        <th scope="row" className="py-2 pr-3 text-left font-normal">
                          <Link
                            href={`/stocks/${holding.symbol}`}
                            className="link rounded-sm text-ink focus-ring"
                          >
                            {holding.name}
                          </Link>
                          <span className="ml-1.5 font-mono text-xs text-ink-tertiary">
                            {holding.symbol.split(".")[0]}
                          </span>
                        </th>
                        <td className="py-2 pl-3 text-right text-ink-secondary tabular-nums">
                          {formatWeight(holding.weightA)}
                        </td>
                        <td className="py-2 pl-3 text-right text-ink-secondary tabular-nums">
                          {formatWeight(holding.weightB)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </details>
            ) : (
              <p className="text-sm text-ink-secondary">These two hold no companies in common.</p>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** Sector weights side by side, with a small bar per cell in the index's chart colour. */
export function ExposureTable({ columns }: { columns: readonly ComparedColumn[] }) {
  const rows = alignExposures(
    columns.map((column) => ({
      slug: column.index.slug,
      slices: column.detail?.exposures.sector ?? [],
    })),
  );
  if (rows.length === 0) {
    return (
      <EmptyState
        framed
        size="sm"
        title="No sector breakdown yet"
        body="Sector weights appear once the indices have a computed composition."
      />
    );
  }
  const bar = (weight: number, color: ChartColor) => (
    <span className="flex items-center justify-end gap-2">
      <span aria-hidden className="h-1.5 w-12 overflow-hidden rounded-full bg-sunken">
        <span
          className="block h-full rounded-full"
          style={{ width: `${Math.min(weight, 1) * 100}%`, background: chartColorVar(color) }}
        />
      </span>
      <span className={weight > 0 ? "text-ink" : "text-ink-tertiary"}>
        {weight > 0 ? formatWeight(weight, 1) : EMPTY_VALUE}
      </span>
    </span>
  );
  return (
    <div className="flex flex-col gap-2">
      <MetricList
        label="Sector exposure by index"
        columns={columns}
        rows={rows.map((row) => ({
          key: row.key,
          label: row.label,
          values: row.weights.map((weight, i) => bar(weight, columns[i].chartColor)),
        }))}
      />
      <TableScroller label="Sector exposure by index">
        <table className="w-full text-sm">
          <caption className="sr-only">Sector weights of the compared indices</caption>
          <thead>
            <ColumnHeads columns={columns} />
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.key} className="border-b border-line last:border-b-0">
                <th scope="row" className={headClass}>
                  {row.label}
                </th>
                {row.weights.map((weight, i) => (
                  <td key={columns[i].index.slug} className={cellClass}>
                    {bar(weight, columns[i].chartColor)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </TableScroller>
      <p className="text-xs text-ink-tertiary">
        Current weights by sector, as of each index’s latest value.{" "}
        {columns.some((column) => column.detail === null)
          ? "Some breakdowns could not be loaded."
          : `${pluralize(rows.length, "sector")} across the compared indices.`}
      </p>
    </div>
  );
}
