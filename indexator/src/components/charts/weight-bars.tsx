import Link from "next/link";

import { cn } from "@/lib/utils/cn";

import { chartColorVar, type ChartColor } from "./colors";
import { formatShare } from "./format";

export interface WeightBarRow {
  key: string;
  label: string;
  /** Secondary text after the label (a ticker, a count). Rendered in mono when `subMono`. */
  sub?: string;
  /** Fraction (0.125 = 12.5%). */
  value: number;
  /** Optional secondary figure on the right, e.g. `<Delta value={change1d} size="xs" />`. */
  secondary?: React.ReactNode;
  /** Makes the row a link (company page, filtered list). */
  href?: string;
}

export interface WeightBarsProps extends Omit<React.ComponentProps<"div">, "children" | "color"> {
  rows: readonly WeightBarRow[];
  /** Accessible name of the list ("Constituent weights"). */
  label: string;
  /** `desc` sorts by value, largest first (default); `none` keeps the given order. */
  sort?: "desc" | "none";
  /** One colour for every bar (bars here encode magnitude, not identity). */
  color?: ChartColor;
  subMono?: boolean;
  /** Header of the secondary column, shown above the rows when set ("1D"). */
  secondaryLabel?: string;
  formatValue?: (value: number) => string;
}

/**
 * A ranked list of horizontal bars: label, bar, share, and an optional secondary figure. Server
 * component (no client JavaScript); rows with `href` are links. Bars scale to the largest value,
 * so the longest bar is the top weight, not 100%.
 *
 * @example <WeightBars label="Weights" rows={constituents.map(c => ({ key: c.id, label: c.name,
 *   sub: c.ticker, value: c.weight, href: `/stocks/${c.symbol}` }))} subMono />
 */
export function WeightBars({
  rows,
  label,
  sort = "desc",
  color = 1,
  subMono = false,
  secondaryLabel,
  formatValue = (value) => formatShare(value, 2),
  className,
  ...props
}: WeightBarsProps) {
  const ordered = sort === "desc" ? [...rows].sort((a, b) => b.value - a.value) : rows;
  const max = Math.max(...ordered.map((row) => row.value), 0);
  const hasSecondary = ordered.some((row) => row.secondary !== undefined);

  return (
    <div data-slot="weight-bars" className={cn("@container min-w-0", className)} {...props}>
      {secondaryLabel && hasSecondary ? (
        <div aria-hidden className="eyebrow text-ink-tertiary mb-1 flex justify-end gap-3 px-2">
          <span className="w-16 text-right">Weight</span>
          <span className="w-16 text-right">{secondaryLabel}</span>
        </div>
      ) : null}
      <ul aria-label={label} className="flex flex-col">
        {ordered.map((row) => {
          const ratio = max > 0 ? Math.max(0, row.value) / max : 0;
          const content = (
            <>
              <span className="flex min-w-0 items-baseline gap-2 @md:col-start-1 @md:row-start-1">
                <span className="text-ink truncate text-sm">{row.label}</span>
                {row.sub ? (
                  <span
                    className={cn("text-ink-tertiary shrink-0 text-xs", subMono && "font-mono")}
                  >
                    {row.sub}
                  </span>
                ) : null}
              </span>
              <span className="col-span-2 flex h-2 items-center @md:col-span-1 @md:col-start-2 @md:row-start-1">
                <span
                  aria-hidden
                  className="block h-2 rounded-r-[4px]"
                  style={{
                    width: `${ratio * 100}%`,
                    minWidth: row.value > 0 ? 2 : 0,
                    background: chartColorVar(color),
                  }}
                />
              </span>
              <span className="col-start-2 row-start-1 flex items-baseline justify-end gap-3 @md:col-start-3">
                <span className="text-ink w-16 text-right text-sm font-medium tabular-nums">
                  {formatValue(row.value)}
                </span>
                {hasSecondary ? (
                  <span className="flex w-16 justify-end text-right">{row.secondary ?? null}</span>
                ) : null}
              </span>
            </>
          );
          const rowClass =
            "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1.5 rounded-md px-2 py-2 @md:grid-cols-[minmax(8rem,2fr)_3fr_auto] @md:gap-y-0";
          return (
            <li key={row.key}>
              {row.href ? (
                <Link
                  href={row.href}
                  className={cn(
                    rowClass,
                    "focus-ring hover:bg-fill duration-fast transition-colors pointer-coarse:min-h-11",
                  )}
                >
                  {content}
                </Link>
              ) : (
                <div className={rowClass}>{content}</div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
