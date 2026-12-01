import { cn } from "@/lib/utils/cn";

const VALUE_SIZES = {
  sm: "text-lg font-semibold",
  md: "text-2xl font-semibold tracking-tight",
  lg: "text-3xl font-semibold tracking-tight",
} as const;

export interface StatProps extends Omit<React.ComponentProps<"div">, "children"> {
  /** What the figure is ("Index level", "Volatility"). */
  label: React.ReactNode;
  /** The figure, already formatted (use the formatters in `@/lib/utils`). "—" when there is none. */
  value: React.ReactNode;
  /** Secondary line: usually a `<Delta>` or a short qualifier ("annualised"). */
  sub?: React.ReactNode;
  /** Sits next to the label: a `<DataBadge>` or an info popover trigger. */
  badge?: React.ReactNode;
  size?: keyof typeof VALUE_SIZES;
  align?: "start" | "end";
  /**
   * Renders the label as `<dt>` and the figure as `<dd>`, for stats placed directly in a `<dl>`
   * (the outer `<div>` is the name-value group the list allows).
   */
  definition?: boolean;
}

/**
 * A labelled figure. Numbers are tabular so columns of stats line up.
 *
 * @example <Stat label="1Y return" value={formatSignedPercent(s.ret1y)} sub={<Delta value={s.change1d} suffix="today" />} />
 */
export function Stat({
  label,
  value,
  sub,
  badge,
  size = "md",
  align = "start",
  definition = false,
  className,
  ...props
}: StatProps) {
  const Term = definition ? "dt" : "div";
  const Value = definition ? "dd" : "span";
  const Sub = definition ? "dd" : "div";
  return (
    <div
      data-slot="stat"
      className={cn("flex flex-col gap-1", align === "end" && "items-end text-right", className)}
      {...props}
    >
      {/* A figure is never clipped: it keeps its full width and the grid around it makes room.
          A long label wraps instead. */}
      <Term className="flex min-h-5 max-w-full items-center gap-1.5">
        <span className="eyebrow text-ink-tertiary">{label}</span>
        {badge}
      </Term>
      <Value className={cn("whitespace-nowrap text-ink tabular-nums", VALUE_SIZES[size])}>
        {value}
      </Value>
      {sub ? <Sub className="text-sm text-ink-secondary">{sub}</Sub> : null}
    </div>
  );
}

/**
 * A row of stats that wraps into a grid: 2 columns on phones, then as many as fit.
 *
 * @example <StatGroup><Stat … /><Stat … /><Stat … /><Stat … /></StatGroup>
 */
export function StatGroup({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="stat-group"
      className={cn(
        "grid grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-[repeat(auto-fit,minmax(8.5rem,1fr))]",
        className,
      )}
      {...props}
    />
  );
}
