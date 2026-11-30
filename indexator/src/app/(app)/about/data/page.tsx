import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";

import { Callout, Longform, LongformSection, type TocItem } from "@/components/content";
import { Badge, DataBadge, Disclaimer, SkeletonText } from "@/components/ui";
import { BENCHMARKS, benchmarkProxyNote } from "@/lib/domain/benchmarks";
import { getProviderInfo } from "@/lib/market";

export const metadata: Metadata = {
  title: "About the data",
  description:
    "Where Indexator's prices, market caps, dividends and exchange rates come from right now, how delayed they are, and why benchmarks are tracked through ETF proxies.",
  alternates: { canonical: "/about/data" },
};

const TOC: readonly TocItem[] = [
  { id: "source", label: "The current source" },
  { id: "reference-facts", label: "Company reference facts" },
  { id: "benchmarks", label: "Benchmarks and ETF proxies" },
  { id: "labels", label: "How figures are labelled" },
  { id: "errors", label: "If something looks wrong" },
];

function delayText(delayMinutes: number | null): string {
  if (delayMinutes === null) return "End of day: figures update after each trading day closes.";
  if (delayMinutes === 0) return "Real time.";
  return `Delayed by at least ${delayMinutes} minutes.`;
}

/** Reads the configured provider at request time, so the page always describes the live setup. */
async function ProviderDetails() {
  await connection();
  const info = getProviderInfo();

  if (info.isDemo) {
    return (
      <>
        <div className="flex flex-wrap items-center gap-2">
          <DataBadge kind="demo" />
          <span className="text-sm text-ink-tertiary">Source: {info.name}</span>
        </div>
        <Callout tone="warning" title="All market figures are simulated right now">
          <p>
            Indexator is running on demo data. Every price, market cap, dividend and exchange rate
            is simulated for demonstration by a deterministic model and does not reflect real
            markets. So every index level, return and chart built from them is illustrative too.
          </p>
        </Callout>
        <p>
          The model is consistent rather than random: the same company on the same day always has
          the same simulated price, and companies in the same sector tend to move together, so that
          indices behave plausibly enough to show how Indexator works. Simulated history starts in
          January 2018. The figures are end-of-day only, and surfaces that show an intraday path use
          a simulated session as well.
        </p>
        <p>
          Every place that shows one of these figures carries a <strong>Demo data</strong> label,
          and a notice at the top of every page says the same.
        </p>
      </>
    );
  }

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant="outline">{info.name}</Badge>
        {info.delayMinutes !== null && info.delayMinutes > 0 ? (
          <DataBadge kind="delayed" delayMinutes={info.delayMinutes} />
        ) : null}
      </div>
      <p>{info.description}</p>
      <dl className="flex flex-col divide-y divide-line rounded-lg border border-line">
        {[
          { term: "Provider", detail: info.name },
          { term: "Delay", detail: delayText(info.delayMinutes) },
          { term: "Attribution", detail: info.attribution },
          { term: "Licence", detail: info.licenseNote },
          {
            term: "Dividends",
            detail: info.capabilities.adjustedPrices
              ? "Dividend-adjusted prices are available, so total return includes dividends."
              : "No dividend-adjusted prices: total return currently equals price return.",
          },
        ].map((row) => (
          <div key={row.term} className="flex flex-col gap-1 px-4 py-3 sm:flex-row sm:gap-6">
            <dt className="w-28 shrink-0 text-sm font-medium text-ink">{row.term}</dt>
            <dd className="text-sm leading-6 text-ink-secondary">{row.detail}</dd>
          </div>
        ))}
      </dl>
      <p>
        Prices are cached once they have been fetched and refreshed after each trading day. Figures
        are not updated during the trading day.
      </p>
    </>
  );
}

export default function DataPage() {
  return (
    <Longform
      eyebrow="About"
      title="About the data"
      description="Where the numbers on Indexator come from right now, how fresh they are, and what they can and cannot tell you."
      toc={TOC}
    >
      <LongformSection id="source" title="The current source">
        <Suspense fallback={<SkeletonText lines={5} />}>
          <ProviderDetails />
        </Suspense>
      </LongformSection>

      <LongformSection id="reference-facts" title="Company reference facts">
        <p>
          Company names, tickers, exchanges, sectors, industries, countries, founding years and
          descriptions are real reference facts, compiled from public sources. They are
          informational and may be out of date: companies rename themselves, change listings and
          reorganise. They are not market data and are the same whichever price source is in use.
        </p>
        <p>
          A security is identified by its ticker and the market identifier code (MIC) of its
          exchange, for example <span className="font-mono text-sm text-ink">NVDA.XNAS</span> for
          NVIDIA on Nasdaq. Claims about the people behind a company are only shown with a cited
          source and a check date — see{" "}
          <Link href="/about/methodology#evidence" className="link">
            claims about people
          </Link>
          .
        </p>
      </LongformSection>

      <LongformSection id="benchmarks" title="Benchmarks and ETF proxies">
        <p>
          You can compare an index with a market benchmark. Indexator does not license the benchmark
          indices themselves, so each one is tracked through an exchange-traded fund (ETF) that
          follows it. An ETF&rsquo;s price is public market data; the official index level is
          licensed. A proxy follows its index closely but not exactly: fund fees, cash holdings and
          the timing of dividends cause small differences.
        </p>
        <div className="relative overflow-x-auto rounded-lg border border-line">
          <table className="w-full min-w-[22rem] text-left text-sm">
            <caption className="sr-only">Benchmarks and the ETFs that track them</caption>
            <thead className="bg-sunken text-ink-tertiary">
              <tr>
                <th scope="col" className="px-4 py-2.5 font-medium">
                  Benchmark
                </th>
                <th scope="col" className="px-4 py-2.5 font-medium">
                  Tracked via
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {BENCHMARKS.map((benchmark) => (
                <tr key={benchmark.id}>
                  <th scope="row" className="px-4 py-2.5 font-normal text-ink">
                    {benchmark.name}
                  </th>
                  <td className="px-4 py-2.5">
                    <Link
                      href={`/stocks/${benchmark.proxyTicker}.${benchmark.proxyMic}`}
                      className="link font-mono"
                    >
                      {benchmark.proxyTicker}
                    </Link>
                    <span className="text-ink-tertiary"> (ETF proxy)</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p>
          Wherever a benchmark appears it says so, for example &ldquo;S&amp;P 500,{" "}
          {benchmarkProxyNote({ proxyTicker: "SPY" })}&rdquo;. Benchmark names are used only to
          describe what the ETF follows.
        </p>
      </LongformSection>

      <LongformSection id="labels" title="How figures are labelled">
        <ul>
          <li>
            <strong>Demo data</strong> — the figure comes from simulated prices.
          </li>
          <li>
            <strong>Backtest</strong> — the value is dated before the index was published and is
            hypothetical.
          </li>
          <li>
            <strong>PR / TR</strong> — price return or total return (dividends included).
          </li>
          <li>
            <strong>As of</strong> — the trading day the latest figure belongs to.
          </li>
        </ul>
        <p>
          The calculation itself is explained in{" "}
          <Link href="/about/methodology" className="link">
            how indices are calculated
          </Link>
          .
        </p>
      </LongformSection>

      <LongformSection id="errors" title="If something looks wrong">
        <p>
          Data sources make mistakes, and so can compiled reference facts. When a company has no
          price for a while, its last price is carried forward and the index is flagged rather than
          filled with an estimate. A figure that cannot be calculated honestly is shown as
          &ldquo;—&rdquo; or &ldquo;No track record yet&rdquo;, never as zero.
        </p>
        <Disclaimer withLink />
      </LongformSection>
    </Longform>
  );
}
