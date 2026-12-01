"use client";

import Link from "next/link";
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronDown, ExternalLink } from "lucide-react";
import { Fragment, useMemo, useState } from "react";

import { Badge, Delta, FilterChip, HorizontalScroller, IconButton } from "@/components/ui";
import type { ConstituentEvidence } from "@/lib/domain/validators";
import { roundWeightsForDisplay } from "@/lib/engine";
import { cn } from "@/lib/utils/cn";
import {
  EMPTY_VALUE,
  formatDate,
  formatMarketCap,
  formatPrice,
  formatSignedNumber,
} from "@/lib/utils/format";

export interface CompositionRow {
  id: string;
  /** Canonical `TICKER.MIC`. */
  symbol: string;
  ticker: string;
  name: string;
  exchangeCode: string;
  exchangeName: string;
  sector: string;
  industry: string;
  countryName: string;
  currency: string;
  isActive: boolean;
  targetWeight: number;
  currentWeight: number | null;
  price: number | null;
  change1d: number | null;
  marketCap: number | null;
  /** `marketCap` converted to the index currency, for sorting across currencies. */
  marketCapInIndexCurrency: number | null;
  rationale: string | null;
  evidence: ConstituentEvidence | null;
}

type SortKey = "weight" | "change" | "marketCap" | "name";
type SortDirection = "asc" | "desc";

const SORTS: readonly { key: SortKey; label: string; first: SortDirection }[] = [
  { key: "weight", label: "Weight", first: "desc" },
  { key: "change", label: "1D change", first: "desc" },
  { key: "marketCap", label: "Market cap", first: "desc" },
  { key: "name", label: "Name", first: "asc" },
];

function sortValue(row: CompositionRow, key: SortKey): number | string | null {
  if (key === "weight") return row.currentWeight ?? row.targetWeight;
  if (key === "change") return row.change1d;
  // Native market caps are in different currencies (₩ figures dwarf $ ones), so they sort on
  // their value in the index currency.
  if (key === "marketCap") return row.marketCapInIndexCurrency;
  return row.name;
}

/** Rows without a value always sort last, whatever the direction. */
function sortRows(
  rows: readonly CompositionRow[],
  key: SortKey,
  direction: SortDirection,
): CompositionRow[] {
  const sign = direction === "asc" ? 1 : -1;
  return [...rows].sort((a, b) => {
    const x = sortValue(a, key);
    const y = sortValue(b, key);
    if (x === null && y === null) return a.name.localeCompare(b.name);
    if (x === null) return 1;
    if (y === null) return -1;
    const order =
      typeof x === "string" || typeof y === "string"
        ? String(x).localeCompare(String(y), "en", { sensitivity: "base" })
        : x - y;
    return order !== 0 ? sign * order : a.name.localeCompare(b.name);
  });
}

function monogram(name: string): string {
  const words = name
    .replace(/[^\p{L}\p{N} ]/gu, " ")
    .split(/\s+/)
    .filter(Boolean);
  const letters = words.length > 1 ? words[0][0] + words[1][0] : (words[0] ?? "?").slice(0, 2);
  return letters.toUpperCase();
}

function percentLabel(value: number | undefined): string {
  return value === undefined ? EMPTY_VALUE : `${value.toFixed(2)}%`;
}

function SortHeader({
  sort,
  active,
  direction,
  onSort,
  align = "end",
  className,
}: {
  sort: (typeof SORTS)[number];
  active: boolean;
  direction: SortDirection;
  onSort: (key: SortKey) => void;
  align?: "start" | "end";
  className?: string;
}) {
  const Icon = !active ? ArrowUpDown : direction === "asc" ? ArrowUp : ArrowDown;
  return (
    <th
      scope="col"
      aria-sort={!active ? "none" : direction === "asc" ? "ascending" : "descending"}
      className={cn("p-0 font-medium", className)}
    >
      <button
        type="button"
        onClick={() => onSort(sort.key)}
        className={cn(
          "flex h-10 w-full items-center gap-1 px-3 text-xs whitespace-nowrap focus-ring hover:text-ink pointer-coarse:h-11",
          align === "end" ? "justify-end" : "justify-start",
          active ? "text-ink" : "text-ink-secondary",
        )}
      >
        {sort.key === "name" ? "Company" : sort.label}
        <Icon aria-hidden className={cn("size-3.5 shrink-0", !active && "text-ink-tertiary")} />
      </button>
    </th>
  );
}

export interface CompositionTableProps {
  rows: readonly CompositionRow[];
  /** The listed composition has not taken effect yet: there are no drifted weights. */
  pending: boolean;
  /** Evidence is part of this index's rule, so a row without it says so. */
  evidenceRequired: boolean;
  /** The index currency, which market caps are compared in when sorting. */
  currency: string;
}

/**
 * Every constituent of an index. Sortable on the client by weight, 1D change, market cap and
 * name; each row expands to the creator's rationale, the cited evidence and — on phones, where
 * only the name and the weight (with the 1D change under it) fit — the target weight, price and
 * market cap.
 */
export function CompositionTable({
  rows,
  pending,
  evidenceRequired,
  currency,
}: CompositionTableProps) {
  const [sort, setSort] = useState<{ key: SortKey; direction: SortDirection }>({
    key: "weight",
    direction: "desc",
  });
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());

  const sorted = useMemo(() => sortRows(rows, sort.key, sort.direction), [rows, sort]);
  const weights = useMemo(() => {
    const target: Record<string, number> = {};
    const current: Record<string, number> = {};
    for (const row of rows) {
      target[row.id] = row.targetWeight;
      if (row.currentWeight !== null) current[row.id] = row.currentWeight;
    }
    return {
      target: roundWeightsForDisplay(target),
      current: pending ? {} : roundWeightsForDisplay(current),
    };
  }, [rows, pending]);

  function onSort(key: SortKey) {
    setSort((previous) =>
      previous.key === key
        ? { key, direction: previous.direction === "asc" ? "desc" : "asc" }
        : { key, direction: SORTS.find((item) => item.key === key)?.first ?? "desc" },
    );
  }

  function toggle(id: string) {
    setOpen((previous) => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  const header = (key: SortKey) => SORTS.find((item) => item.key === key) ?? SORTS[0];
  const activeSort = header(sort.key);

  return (
    <div className="flex flex-col gap-3">
      <div className="md:hidden">
        <HorizontalScroller aria-label="Sort companies" gap="sm">
          {SORTS.map((item) => {
            const active = sort.key === item.key;
            return (
              <FilterChip
                key={item.key}
                pressed={active}
                onPressedChange={() => onSort(item.key)}
                icon={
                  active ? (
                    sort.direction === "asc" ? (
                      <ArrowUp aria-hidden />
                    ) : (
                      <ArrowDown aria-hidden />
                    )
                  ) : undefined
                }
              >
                {item.label}
              </FilterChip>
            );
          })}
        </HorizontalScroller>
      </div>
      <p aria-live="polite" className="sr-only">
        {`Sorted by ${activeSort.label.toLowerCase()}${sort.key === "marketCap" ? ` (value in ${currency})` : ""}, ${sort.direction === "asc" ? "ascending" : "descending"}`}
      </p>

      <div className="overflow-hidden rounded-xl border border-line bg-surface">
        <table className="w-full table-fixed border-collapse text-sm">
          <caption className="sr-only">
            Companies in this index with weight, price, one-day change and market capitalisation
          </caption>
          <thead className="border-b border-line bg-sunken">
            <tr>
              <SortHeader
                sort={header("name")}
                active={sort.key === "name"}
                direction={sort.direction}
                onSort={onSort}
                align="start"
              />
              <SortHeader
                sort={header("weight")}
                active={sort.key === "weight"}
                direction={sort.direction}
                onSort={onSort}
                className="w-[5.75rem] md:w-32"
              />
              <th
                scope="col"
                className="hidden w-28 px-3 text-right text-xs font-medium text-ink-secondary md:table-cell"
              >
                Price
              </th>
              <SortHeader
                sort={header("change")}
                active={sort.key === "change"}
                direction={sort.direction}
                onSort={onSort}
                className="hidden w-28 md:table-cell"
              />
              <SortHeader
                sort={header("marketCap")}
                active={sort.key === "marketCap"}
                direction={sort.direction}
                onSort={onSort}
                className="hidden w-32 md:table-cell"
              />
              <th scope="col" className="w-12 p-0">
                <span className="sr-only">Details</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {sorted.map((row) => {
              const expanded = open.has(row.id);
              const current = weights.current[row.id];
              const target = weights.target[row.id];
              const shown = current ?? target;
              const drift = current !== undefined && target !== undefined ? current - target : null;
              const detailsId = `constituent-${row.id}`;
              return (
                <Fragment key={row.id}>
                  <tr
                    data-testid="constituent-row"
                    data-symbol={row.symbol}
                    className={cn("border-line", !expanded && "border-b last:border-b-0")}
                  >
                    <th scope="row" className="py-2.5 pr-1 pl-3 text-left font-normal">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span
                          aria-hidden
                          className="flex size-8 shrink-0 items-center justify-center rounded-md bg-fill text-2xs font-semibold tracking-wide text-ink-secondary"
                        >
                          {monogram(row.name)}
                        </span>
                        <span className="flex min-w-0 flex-col">
                          <Link
                            href={`/stocks/${row.symbol}`}
                            className="line-clamp-2 rounded-sm font-medium text-ink focus-ring hover:text-accent-ink md:truncate"
                          >
                            {row.name}
                          </Link>
                          <span className="flex min-w-0 items-center gap-1.5 text-xs text-ink-tertiary">
                            <span className="truncate">
                              <span className="font-mono">{row.ticker}</span>
                              {` · ${row.exchangeCode}`}
                            </span>
                            {row.isActive ? null : (
                              <Badge variant="warning" size="sm">
                                Delisted
                              </Badge>
                            )}
                          </span>
                        </span>
                      </div>
                    </th>
                    <td className="px-3 py-2.5 text-right tabular-nums">
                      <span className="block font-medium text-ink">{percentLabel(shown)}</span>
                      {current !== undefined ? (
                        <span className="hidden text-xs text-ink-tertiary md:block">
                          {`target ${percentLabel(target)}`}
                        </span>
                      ) : null}
                      {/* Phones fold the 1D change under the weight so the name keeps the width. */}
                      <Delta value={row.change1d} size="xs" className="md:hidden" />
                    </td>
                    <td className="hidden px-3 py-2.5 text-right text-ink tabular-nums md:table-cell">
                      {formatPrice(row.price, row.currency)}
                    </td>
                    <td className="hidden px-3 py-2.5 text-right md:table-cell">
                      <Delta value={row.change1d} />
                    </td>
                    <td className="hidden px-3 py-2.5 text-right text-ink tabular-nums md:table-cell">
                      {formatMarketCap(row.marketCap, row.currency)}
                    </td>
                    <td className="py-1 pr-1 text-right">
                      <IconButton
                        variant="ghost"
                        size="md"
                        tooltip={false}
                        aria-label={`${expanded ? "Hide" : "Show"} details for ${row.name}`}
                        aria-expanded={expanded}
                        aria-controls={detailsId}
                        onClick={() => toggle(row.id)}
                      >
                        <ChevronDown
                          aria-hidden
                          className={cn(
                            "transition-transform duration-fast",
                            expanded && "rotate-180",
                          )}
                        />
                      </IconButton>
                    </td>
                  </tr>
                  {expanded ? (
                    <tr id={detailsId} className="border-b border-line last:border-b-0">
                      {/* A colSpan counts hidden columns too, so phones (3 columns) and wider
                          screens (6) each get their own cell. */}
                      <td colSpan={3} className="px-3 pt-0 pb-4 md:hidden">
                        <RowDetails
                          row={row}
                          drift={drift}
                          target={current !== undefined ? target : undefined}
                          evidenceRequired={evidenceRequired}
                        />
                      </td>
                      <td colSpan={6} className="hidden pt-0 pr-3 pb-4 pl-[3.375rem] md:table-cell">
                        <RowDetails row={row} drift={drift} evidenceRequired={evidenceRequired} />
                      </td>
                    </tr>
                  ) : null}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Fact({
  label,
  children,
  className,
}: {
  label: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex min-w-0 flex-col gap-0.5", className)}>
      <dt className="text-xs text-ink-tertiary">{label}</dt>
      <dd className="text-sm text-ink tabular-nums">{children}</dd>
    </div>
  );
}

function RowDetails({
  row,
  drift,
  target,
  evidenceRequired,
}: {
  row: CompositionRow;
  drift: number | null;
  /** The rounded target weight, on phones where the row shows only the current one. */
  target?: number;
  evidenceRequired: boolean;
}) {
  return (
    <div className="flex flex-col gap-4 rounded-lg bg-sunken p-4">
      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4">
        <Fact label="Price" className="md:hidden">
          {formatPrice(row.price, row.currency)}
        </Fact>
        <Fact label="Market cap" className="md:hidden">
          {formatMarketCap(row.marketCap, row.currency)}
        </Fact>
        {target !== undefined ? <Fact label="Target weight">{percentLabel(target)}</Fact> : null}
        <Fact label="Drift from target">
          {drift === null ? EMPTY_VALUE : `${formatSignedNumber(drift, 2)} pts`}
        </Fact>
        <Fact label="Sector">{row.sector}</Fact>
        <Fact label="Country">{row.countryName}</Fact>
        <Fact label="Listed on">{`${row.exchangeName} · ${row.currency}`}</Fact>
      </dl>

      <div className="flex flex-col gap-1">
        <h4 className="text-xs text-ink-tertiary">Why it is in the index</h4>
        <p className="max-w-prose text-sm text-pretty text-ink">
          {row.rationale ?? "The creator has not added a note for this company."}
        </p>
      </div>

      {row.evidence ? (
        <div className="flex flex-col gap-1.5 border-l-2 border-line-strong pl-3">
          <h4 className="text-xs text-ink-tertiary">Cited evidence</h4>
          <p className="max-w-prose text-sm text-pretty text-ink">{row.evidence.claim}</p>
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-secondary">
            <a
              href={row.evidence.sourceUrl}
              target="_blank"
              rel="noopener nofollow"
              className="inline-flex max-w-full items-center gap-1 link"
            >
              <span className="truncate">{row.evidence.sourceTitle}</span>
              <ExternalLink aria-hidden className="size-3 shrink-0" />
              <span className="sr-only">(opens in a new tab)</span>
            </a>
            <span>{`Checked on ${formatDate(row.evidence.checkedOn)}`}</span>
          </p>
        </div>
      ) : evidenceRequired ? (
        <p className="text-sm text-warning">
          No evidence is cited for this company, although the index&rsquo;s rule asks for it.
        </p>
      ) : null}
    </div>
  );
}
