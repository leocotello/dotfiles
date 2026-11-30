import { cn } from "@/lib/utils/cn";

export interface ChartFrameProps extends Omit<React.ComponentProps<"figure">, "title"> {
  /** The chart's name. Rendered as a heading (`as`), sentence case. */
  title?: React.ReactNode;
  /** One line under the title: what is plotted, units, period. */
  subtitle?: React.ReactNode;
  /** Controls that belong to this chart only (a return-type switch, an export link). */
  actions?: React.ReactNode;
  /**
   * The provenance row under the chart: `DataBadge`s (demo, backtest/live, PR/TR) and a short
   * source/as-of note. Every chart of prices or returns needs one.
   */
  caption?: React.ReactNode;
  /** Heading level of the title. */
  as?: "h2" | "h3" | "h4";
  headingId?: string;
  /** `card` draws the surface, border and padding; `bare` only lays the parts out. */
  variant?: "card" | "bare";
}

/**
 * The consistent shell around every chart: title + subtitle + actions on top, the chart, then the
 * provenance caption. Padding is 16px on phones and 24px from `sm`.
 *
 * @example
 * <ChartFrame title="Sector allocation" subtitle="Share of index weight"
 *   caption={<><DataBadge kind="demo" short /> As of Nov 27, 2026</>}>
 *   <DonutChart data={sectors} label="Sectors" />
 * </ChartFrame>
 */
export function ChartFrame({
  title,
  subtitle,
  actions,
  caption,
  as: Heading = "h3",
  headingId,
  variant = "card",
  className,
  children,
  ...props
}: ChartFrameProps) {
  const hasHeader = title || subtitle || actions;
  return (
    <figure
      data-slot="chart-frame"
      aria-labelledby={title && headingId ? headingId : undefined}
      className={cn(
        "flex min-w-0 flex-col gap-4",
        variant === "card" && "border-line bg-surface rounded-xl border p-4 sm:p-6",
        className,
      )}
      {...props}
    >
      {hasHeader ? (
        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
          {title || subtitle ? (
            <div className="flex min-w-0 flex-col gap-0.5">
              {title ? (
                <Heading id={headingId} className="heading-sm text-ink">
                  {title}
                </Heading>
              ) : null}
              {subtitle ? <p className="text-ink-secondary text-sm">{subtitle}</p> : null}
            </div>
          ) : null}
          {actions ? <div className="flex shrink-0 items-center gap-2">{actions}</div> : null}
        </div>
      ) : null}
      <div className="min-w-0">{children}</div>
      {caption ? (
        <figcaption className="text-ink-tertiary flex flex-wrap items-center gap-x-2 gap-y-1.5 text-xs">
          {caption}
        </figcaption>
      ) : null}
    </figure>
  );
}
