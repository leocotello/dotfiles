import Link from "next/link";

import { cn } from "@/lib/utils/cn";

/** The standing disclosure. Shown in the footer of every page; reuse it rather than rephrasing it. */
export const STANDING_DISCLOSURE =
  "Indices on Indexator are user-created thematic baskets for tracking ideas. They are not regulated benchmarks, funds or investable products, and nothing here is investment advice.";

const PRESETS = {
  standing: STANDING_DISCLOSURE,
  backtest:
    "Values before an index's publication date are a hypothetical backtest: they show how today's rules would have behaved, not results anyone achieved. Past performance, real or simulated, says nothing certain about the future.",
  demo: "Prices and performance shown here are simulated for illustration. They are not real market data.",
} as const;

export interface DisclaimerProps extends React.ComponentProps<"p"> {
  /** A ready-made text. Ignored when `children` are given. */
  preset?: keyof typeof PRESETS;
  /** Appends a "Read the full disclaimer" link to /legal/disclaimer. */
  withLink?: boolean;
}

/**
 * Small print: disclosures and caveats that must be present but should not shout.
 *
 * @example <Disclaimer preset="backtest" />
 * @example <Disclaimer>Benchmarks are tracked through ETF proxies.</Disclaimer>
 */
export function Disclaimer({
  preset = "standing",
  withLink = false,
  className,
  children,
  ...props
}: DisclaimerProps) {
  return (
    <p
      data-slot="disclaimer"
      className={cn("text-ink-tertiary max-w-3xl text-xs leading-5 text-pretty", className)}
      {...props}
    >
      {children ?? PRESETS[preset]}
      {withLink ? (
        <>
          {" "}
          <Link href="/legal/disclaimer" className="link text-ink-secondary">
            Read the full disclaimer
          </Link>
        </>
      ) : null}
    </p>
  );
}
