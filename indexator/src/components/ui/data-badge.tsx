"use client";

import Link from "next/link";
import { Clock, FlaskConical, History, Layers, Minus, Radio, Sparkles } from "lucide-react";

import { cn } from "@/lib/utils/cn";

import { Popover, PopoverContent, PopoverTrigger } from "./popover";

export type DataBadgeKind =
  "demo" | "backtest" | "live" | "delayed" | "price-return" | "total-return" | "example";

interface KindSpec {
  label: string;
  short: string;
  icon: React.ReactNode;
  tone: string;
  /** One sentence, plain words. */
  explanation: string;
  href: "/about/data" | "/about/methodology";
  linkLabel: string;
}

const KINDS: Record<DataBadgeKind, KindSpec> = {
  demo: {
    label: "Demo data",
    short: "Demo",
    icon: <FlaskConical />,
    tone: "bg-warning-subtle text-warning",
    explanation:
      "These prices and performance figures are simulated for illustration. They are not real market data.",
    href: "/about/data",
    linkLabel: "About the data",
  },
  backtest: {
    label: "Backtest",
    short: "Backtest",
    icon: <History />,
    tone: "border border-dashed border-line-strong text-ink-secondary",
    explanation:
      "Values from before this index was published are a hypothetical backtest of its current rules, not a track record.",
    href: "/about/methodology",
    linkLabel: "How indices are calculated",
  },
  live: {
    label: "Live tracking",
    short: "Live",
    icon: <Radio />,
    tone: "bg-gain-subtle text-gain",
    explanation: "Values recorded day by day since this index was published.",
    href: "/about/methodology",
    linkLabel: "How indices are calculated",
  },
  delayed: {
    label: "Delayed",
    short: "Delayed",
    icon: <Clock />,
    tone: "bg-fill text-ink-secondary",
    explanation:
      "Prices are delayed, not real time. Most figures update once a day after markets close.",
    href: "/about/data",
    linkLabel: "About the data",
  },
  "price-return": {
    label: "Price return",
    short: "PR",
    icon: <Minus />,
    tone: "bg-fill text-ink-secondary",
    explanation: "Price return follows share prices only. Dividends are left out.",
    href: "/about/methodology",
    linkLabel: "How returns are calculated",
  },
  "total-return": {
    label: "Total return",
    short: "TR",
    icon: <Layers />,
    tone: "bg-fill text-ink-secondary",
    explanation: "Total return follows share prices and assumes dividends are reinvested.",
    href: "/about/methodology",
    linkLabel: "How returns are calculated",
  },
  example: {
    label: "Example index",
    short: "Example",
    icon: <Sparkles />,
    tone: "bg-accent-subtle text-accent-ink",
    explanation:
      "An example basket built by Indexator to show what an index can look like. It is not a recommendation.",
    href: "/about/methodology",
    linkLabel: "What an Indexator index is",
  },
};

export interface DataBadgeProps extends Omit<React.ComponentProps<"button">, "children"> {
  kind: DataBadgeKind;
  /** Use the abbreviated label ("PR", "TR", "Demo") where space is tight. The full name stays the accessible name. */
  short?: boolean;
  /** Only for `kind="delayed"`: the provider's delay, shown as "Delayed 15 min". */
  delayMinutes?: number | null;
  /**
   * `false` renders a plain label without the explanation popover. Use it where a button is not
   * allowed — inside a link or another button (e.g. on a clickable card).
   */
  interactive?: boolean;
  size?: "sm" | "md";
}

/**
 * The honest-data label. Put one on every module that shows a price, return, level or chart:
 * `demo` whenever the provider is the demo provider, `backtest` / `live` on track records,
 * `price-return` / `total-return` next to return figures, `delayed` on quotes, `example` on
 * Indexator's own sample indices. Tapping it explains the term in one sentence and links to
 * the relevant "About" page.
 *
 * @example <DataBadge kind="demo" />
 * @example <DataBadge kind="total-return" short />
 */
export function DataBadge({
  kind,
  short = false,
  delayMinutes,
  interactive = true,
  size = "md",
  className,
  ...props
}: DataBadgeProps) {
  const spec = KINDS[kind];
  const delay = kind === "delayed" && delayMinutes ? ` ${delayMinutes} min` : "";
  const text = (short ? spec.short : spec.label) + delay;
  const classes = cn(
    "inline-flex shrink-0 items-center gap-1 rounded-full font-medium whitespace-nowrap [&_svg]:size-3 [&_svg]:shrink-0",
    size === "sm" ? "h-5 px-2 text-2xs" : "h-6 px-2.5 text-xs",
    spec.tone,
    className,
  );
  const content = (
    <>
      <span aria-hidden className="contents">
        {spec.icon}
      </span>
      {text}
      {short ? <span className="sr-only"> ({spec.label})</span> : null}
    </>
  );

  if (!interactive) {
    return (
      <span data-slot="data-badge" data-kind={kind} className={classes}>
        {content}
      </span>
    );
  }
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          data-slot="data-badge"
          data-kind={kind}
          className={cn(
            classes,
            "focus-ring hit-area duration-fast cursor-help transition-opacity hover:opacity-80",
          )}
          {...props}
        >
          {content}
          <span className="sr-only">. What does this mean?</span>
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="flex flex-col gap-2">
        <p className="text-ink font-medium">{spec.label}</p>
        <p className="text-ink-secondary text-pretty">{spec.explanation}</p>
        <Link href={spec.href} className="link self-start">
          {spec.linkLabel}
        </Link>
      </PopoverContent>
    </Popover>
  );
}
