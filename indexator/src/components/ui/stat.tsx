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
  className,
  ...props
}: StatProps) {
  return (
    <div
      data-slot="stat"
      className={cn(
        "flex min-w-0 flex-col gap-1",
        align === "end" && "items-end text-right",
        className,
      )}
      {...props}
    >
      <div className="flex h-5 max-w-full items-center gap-1.5">
        <span className="eyebrow text-ink-tertiary truncate">{label}</span>
        {badge}
      </div>
      <span className={cn("text-ink truncate tabular-nums", VALUE_SIZES[size])}>{value}</span>
      {sub ? <div className="text-ink-secondary text-sm">{sub}</div> : null}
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
