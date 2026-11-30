import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils/cn";
import { EMPTY_VALUE, formatSignedPercent, trendOf, type Trend } from "@/lib/utils/format";

const deltaVariants = cva(
  "inline-flex items-center gap-1 font-medium whitespace-nowrap tabular-nums",
  {
    variants: {
      trend: {
        up: "text-gain",
        down: "text-loss",
        flat: "text-ink-secondary",
        none: "text-ink-tertiary",
      },
      size: {
        xs: "text-xs",
        sm: "text-sm",
        md: "text-base",
        lg: "text-lg",
      },
      /** `pill` adds a tinted background, for a delta that must stand on its own (hero figures). */
      variant: {
        text: "",
        pill: "rounded-full px-2 py-0.5",
      },
    },
    compoundVariants: [
      { variant: "pill", trend: "up", className: "bg-gain-subtle" },
      { variant: "pill", trend: "down", className: "bg-loss-subtle" },
      { variant: "pill", trend: "flat", className: "bg-fill" },
      { variant: "pill", trend: "none", className: "bg-fill" },
    ],
    defaultVariants: { size: "sm", variant: "text" },
  },
);

const TREND_WORD: Record<Trend, string> = { up: "Up", down: "Down", flat: "Unchanged" };

function Arrow({ trend }: { trend: Trend }) {
  if (trend === "flat") {
    return (
      <svg aria-hidden viewBox="0 0 8 8" className="size-[0.62em] shrink-0" fill="currentColor">
        <rect x="0" y="3" width="8" height="2" rx="1" />
      </svg>
    );
  }
  return (
    <svg
      aria-hidden
      viewBox="0 0 8 8"
      className={cn("size-[0.62em] shrink-0", trend === "down" && "rotate-180")}
      fill="currentColor"
    >
      <path d="M4 .8 7.6 7H.4L4 .8Z" />
    </svg>
  );
}

export interface DeltaProps
  extends
    Omit<React.ComponentProps<"span">, "children">,
    Omit<VariantProps<typeof deltaVariants>, "trend"> {
  /** A return or change as a fraction (0.0123 = +1.23%). `null`/`undefined` renders "—". */
  value: number | null | undefined;
  decimals?: number;
  /** Hide the ▲/▼ glyph (the sign always stays). */
  hideArrow?: boolean;
  /** Text after the figure, in the neutral colour — typically the period: "1D", "since launch". */
  suffix?: React.ReactNode;
}

/**
 * A signed percentage change. Direction is always carried three ways — sign, arrow and colour —
 * so it never depends on colour alone. A value that prints as 0.00% is neutral.
 *
 * @example <Delta value={stats.change1d} />            // ▲ +1.24%
 * @example <Delta value={stats.ret1y} suffix="1Y" variant="pill" />
 */
export function Delta({
  value,
  decimals = 2,
  size,
  variant,
  hideArrow = false,
  suffix,
  className,
  ...props
}: DeltaProps) {
  const missing = value === null || value === undefined || !Number.isFinite(value);
  if (missing) {
    return (
      <span
        data-slot="delta"
        className={cn(deltaVariants({ trend: "none", size, variant }), className)}
        {...props}
      >
        <span aria-hidden>{EMPTY_VALUE}</span>
        <span className="sr-only">No data</span>
        {suffix ? <span className="text-ink-tertiary font-normal">{suffix}</span> : null}
      </span>
    );
  }
  const trend = trendOf(value, decimals);
  return (
    <span
      data-slot="delta"
      data-trend={trend}
      className={cn(deltaVariants({ trend, size, variant }), className)}
      {...props}
    >
      {hideArrow ? null : <Arrow trend={trend} />}
      <span className="sr-only">{TREND_WORD[trend]} </span>
      {formatSignedPercent(value, decimals)}
      {suffix ? <span className="text-ink-tertiary font-normal">{suffix}</span> : null}
    </span>
  );
}
