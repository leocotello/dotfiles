import { cn } from "@/lib/utils/cn";
import { formatSignedPercent, trendOf } from "@/lib/utils/format";

export interface ContributionBarRow {
  key: string;
  label: string;
  /** A ticker or note after the label. */
  sub?: string;
  /** Contribution to the index return, as a fraction (0.0123 = +1.23 points of return). */
  value: number;
}

export interface ContributionBarsProps extends Omit<React.ComponentProps<"div">, "children"> {
  rows: readonly ContributionBarRow[];
  /** Accessible name ("Contribution to 1M return"). */
  label: string;
  /** `desc` = largest positive first, largest negative last (default); `none` keeps the order. */
  sort?: "desc" | "none";
  decimals?: number;
  subMono?: boolean;
}

/** Room reserved past each bar tip for its value label. */
const LABEL_RESERVE = "3.75rem";

/**
 * Diverging bars around a zero axis: what each constituent added to (right, gain colour) or took
 * from (left, loss colour) the index return. Every value is printed with its sign at the bar tip,
 * so direction never depends on colour. Server component; one shared scale for both sides.
 *
 * @example <ContributionBars label="Contribution to 1M return"
 *   rows={rows.map(r => ({ key: r.id, label: names[r.id], value: r.contribution }))} />
 */
export function ContributionBars({
  rows,
  label,
  sort = "desc",
  decimals = 2,
  subMono = false,
  className,
  ...props
}: ContributionBarsProps) {
  const ordered = sort === "desc" ? [...rows].sort((a, b) => b.value - a.value) : rows;
  const finite = ordered.filter((row) => Number.isFinite(row.value));
  const maxPos = Math.max(0, ...finite.map((row) => row.value));
  const maxNeg = Math.max(0, ...finite.map((row) => -row.value));
  const span = maxPos + maxNeg;
  const negReserve = maxNeg > 0 ? LABEL_RESERVE : "0rem";
  const posReserve = maxPos > 0 || maxNeg === 0 ? LABEL_RESERVE : "0rem";
  const scaleWidth = `(100% - ${negReserve} - ${posReserve})`;
  const zero = `calc(${negReserve} + ${scaleWidth} * ${span > 0 ? maxNeg / span : 0})`;

  return (
    <div data-slot="contribution-bars" className={cn("@container min-w-0", className)} {...props}>
      <ul aria-label={label} className="flex flex-col">
        {ordered.map((row) => {
          const trend = trendOf(row.value, decimals);
          const share = span > 0 ? Math.abs(row.value) / span : 0;
          const width = `calc(${scaleWidth} * ${share})`;
          const positive = row.value >= 0;
          const text = formatSignedPercent(row.value, decimals);
          return (
            <li
              key={row.key}
              className="grid grid-cols-1 gap-y-1 px-2 py-1.5 @md:grid-cols-[minmax(8rem,2fr)_3fr] @md:items-center @md:gap-x-4"
            >
              <span className="flex min-w-0 items-baseline gap-2">
                <span className="text-ink truncate text-sm">{row.label}</span>
                {row.sub ? (
                  <span
                    className={cn("text-ink-tertiary shrink-0 text-xs", subMono && "font-mono")}
                  >
                    {row.sub}
                  </span>
                ) : null}
              </span>
              <span className="relative block h-5">
                <span
                  aria-hidden
                  className="bg-chart-baseline absolute inset-y-[-6px] w-px"
                  style={{ left: zero }}
                />
                {trend !== "flat" ? (
                  <span
                    aria-hidden
                    className={cn(
                      "absolute top-1/2 h-2.5 -translate-y-1/2",
                      positive ? "bg-gain rounded-r-[4px]" : "bg-loss rounded-l-[4px]",
                    )}
                    style={
                      positive
                        ? { left: `calc(${zero} + 1px)`, width }
                        : { right: `calc(100% - ${zero})`, width }
                    }
                  />
                ) : null}
                <span
                  className="text-ink-secondary absolute top-1/2 -translate-y-1/2 text-xs font-medium whitespace-nowrap tabular-nums"
                  style={
                    positive
                      ? { left: `calc(${zero} + ${width} + 6px)` }
                      : { right: `calc(100% - ${zero} + ${width} + 6px)` }
                  }
                >
                  <span className="sr-only">
                    {trend === "up" ? "Added " : trend === "down" ? "Subtracted " : ""}
                  </span>
                  {text}
                </span>
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
