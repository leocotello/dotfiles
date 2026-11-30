import type { Metadata } from "next";
import Link from "next/link";

import { Callout, Formula, Longform, LongformSection, type TocItem } from "@/components/content";
import { Disclaimer } from "@/components/ui";
import { MAX_CONSTITUENTS, MIN_CONSTITUENTS } from "@/lib/domain/methodology";

export const metadata: Metadata = {
  title: "How indices are calculated",
  description:
    "How Indexator calculates an index: base value 1,000, units from weights, price and total return, rebalancing, versions, backtest and live tracking, currency conversion and rounding.",
  alternates: { canonical: "/about/methodology" },
};

const TOC: readonly TocItem[] = [
  { id: "what-an-index-is", label: "What an index is here" },
  { id: "worked-example", label: "A worked example" },
  { id: "weighting", label: "Weighting" },
  { id: "price-and-total-return", label: "Price and total return" },
  { id: "rebalancing", label: "Rebalancing" },
  { id: "versions", label: "Changes and versions" },
  { id: "late-entrants", label: "Companies that list later" },
  { id: "backtest-and-live", label: "Backtest and live tracking" },
  { id: "currency", label: "Currency conversion" },
  { id: "returns-and-rounding", label: "Returns and rounding" },
  { id: "index-types", label: "Curated and rules-based" },
  { id: "evidence", label: "Claims about people" },
  { id: "limitations", label: "Limitations" },
];

export default function MethodologyPage() {
  return (
    <Longform
      eyebrow="About"
      title="How indices are calculated"
      description="Every index on Indexator is calculated the same way, by the same code. This page explains it in plain language, with one small example you can follow with a calculator."
      toc={TOC}
    >
      <LongformSection id="what-an-index-is" title="What an index is here">
        <p>
          An Indexator index is a basket of {MIN_CONSTITUENTS} to {MAX_CONSTITUENTS} publicly traded
          companies chosen by its creator, turned into a single number that shows how the group has
          moved over time. It is a way to track and share an idea.
        </p>
        <p>
          It is not a regulated benchmark, a fund or an investable product, and nothing on Indexator
          is investment advice. No money is invested and nothing is bought or held: the index is
          calculated as if a portfolio held the companies, so that its moves can be followed.
        </p>
        <p>
          Every index starts at a level of <strong>1,000</strong> on its first trading day. Each
          index page also has its own methodology section, generated from that index&rsquo;s actual
          settings, which says how it is weighted, how often it is rebalanced, which currencies it
          converts and anything unusual that happened to it.
        </p>
      </LongformSection>

      <LongformSection id="worked-example" title="A worked example">
        <p>
          Take an index of two companies with custom weights: <strong>Company A at 60%</strong> and{" "}
          <strong>Company B at 40%</strong>, both trading in US dollars. The numbers are made up to
          keep the arithmetic easy.
        </p>
        <h3>Day 1: the start</h3>
        <p>
          The level is 1,000. Its weights decide how much of it goes to each company, and the
          closing prices decide how many <em>units</em> of each that buys.
        </p>
        <Formula>
          {`A: 1,000 × 60% ÷ $50.00 = 12 units
B: 1,000 × 40% ÷ $20.00 = 20 units`}
        </Formula>
        <h3>Day 2: prices move</h3>
        <p>The units stay the same; the level is what they are worth at the new closing prices.</p>
        <Formula>
          {`A: 12 × $55.00 = 660.00
B: 20 × $19.00 = 380.00
Index level    = 1,040.00   (+4.00%)`}
        </Formula>
        <p>
          The weights have drifted: A is now 660 ÷ 1,040 = 63.46% of the index and B is 36.54%.
          Nothing changes them until the next rebalance.
        </p>
        <h3>A rebalance at that close</h3>
        <p>
          If Day 2 is a rebalance date, the units are recalculated from the same formula with that
          day&rsquo;s level and prices, which puts the weights back to 60% and 40%. The level itself
          does not move on a rebalance.
        </p>
        <Formula>
          {`A: 1,040 × 60% ÷ $55.00 = 11.3455 units
B: 1,040 × 40% ÷ $19.00 = 21.8947 units
Index level stays at 1,040.00`}
        </Formula>
        <h3>The same day in total return</h3>
        <p>
          Suppose B paid a $0.50 dividend per share that day. The price return index ignores it and
          reads 1,040.00. The total return index counts it as if it had been put back into B:
        </p>
        <Formula>
          {`A: 12 × $55.00          = 660.00
B: 20 × ($19.00 + $0.50) = 390.00
Total return level       = 1,050.00   (+5.00%)`}
        </Formula>
        <Callout>
          <p>
            In practice total return is calculated from dividend-adjusted closing prices supplied by
            the data source, which gives the same result as reinvesting each dividend in the company
            that paid it on the day it goes ex-dividend.
          </p>
        </Callout>
      </LongformSection>

      <LongformSection id="weighting" title="Weighting">
        <p>
          Each index uses one of three weighting methods, and the weights always add up to 100%.
        </p>
        <ul>
          <li>
            <strong>Equal weight</strong> — every company gets the same share: 1 ÷ the number of
            companies.
          </li>
          <li>
            <strong>Custom weight</strong> — the creator sets a target for each company. The targets
            are checked to total exactly 100% before anything is saved.
          </li>
          <li>
            <strong>Market-cap weight</strong> — each company&rsquo;s weight is proportional to its
            market capitalisation (shares outstanding × closing price, converted into the index
            currency) on the day the weights are set. The most recently reported share count is used
            for past dates too, so historical market-cap weights are an approximation, and no
            adjustment is made for free float. A company without a share count gets an equal share
            and the rest is divided by market capitalisation.
          </li>
        </ul>
        <Formula>
          {`units_i       = index level × weight_i ÷ price_i
index level_t = Σ units_i × price_i,t`}
        </Formula>
        <p>
          The first line runs at the start, at every rebalance and whenever the composition changes;
          the second runs on every other trading day. A trading day is any day on which at least one
          company in the index has a closing price. When one company&rsquo;s market is closed on a
          day others trade, its most recent closing price is used.
        </p>
      </LongformSection>

      <LongformSection id="price-and-total-return" title="Price return and total return">
        <p>Two versions of every index are calculated side by side, both starting at 1,000.</p>
        <ul>
          <li>
            <strong>Price return (PR)</strong> uses closing prices adjusted for share splits only.
            It shows price changes and leaves dividends out.
          </li>
          <li>
            <strong>Total return (TR)</strong> uses closing prices adjusted for splits and
            dividends, as if each dividend were reinvested in the company that paid it. No tax is
            deducted.
          </li>
        </ul>
        <p>
          Charts and figures are always labelled PR or TR. A share split never moves either version.
          Other corporate events, such as spin-offs or mergers, are reflected only as far as the
          data source&rsquo;s adjusted prices capture them. If the data source has no
          dividend-adjusted prices, the total return series is identical to the price return series.
        </p>
      </LongformSection>

      <LongformSection id="rebalancing" title="Rebalancing">
        <p>
          A creator chooses how often their index returns to its target weights: never, monthly,
          quarterly, twice a year or once a year. A rebalance happens at the close of the last
          trading day of each period, using that day&rsquo;s closing prices, and does not change the
          level on the day it happens.
        </p>
        <p>
          An index that is never rebalanced is buy-and-hold: the weights are set once and then drift
          with prices for as long as the composition stays the same.
        </p>
      </LongformSection>

      <LongformSection id="versions" title="Changes and versions">
        <p>
          A published index keeps its record. When its creator changes the companies, the weights or
          the rules, the change becomes a new <strong>version</strong> of the index, effective from
          the next trading day. At the close of the first trading day on or after that date, the
          companies that leave are removed at that day&rsquo;s closing price, the new composition
          takes over, and the index continues from the same level.
        </p>
        <p>
          Values that were already published are never recalculated with the new rules. Each index
          page lists its versions and the events that changed it. A draft that has never been
          published can be edited freely, because it has no record yet.
        </p>
      </LongformSection>

      <LongformSection id="late-entrants" title="Companies that list later">
        <p>
          A company that has no price yet when the index starts, for example because it listed
          later, is never given an estimated or back-filled price. Until it has one, its weight is
          spread proportionally over the companies that do.
        </p>
        <p>
          It joins at the first scheduled rebalance on or after its first trading day, or, in an
          index that is never rebalanced, on its first trading day itself (the existing holdings are
          scaled down to make room). Every such case is recorded on the index page. The index starts
          on the first trading day on or after its chosen start date for which at least one company
          has a price.
        </p>
      </LongformSection>

      <LongformSection id="backtest-and-live" title="Backtest and live tracking">
        <p>
          An index can start in the past. Values dated before the day it was published are a{" "}
          <strong>hypothetical backtest</strong>: they apply today&rsquo;s composition and rules to
          past prices. The companies were chosen with knowledge of what happened since and nobody
          tracked the index at the time, so a backtest says nothing reliable about the future.
        </p>
        <p>
          Values from the publication day onwards are <strong>live tracking</strong>, calculated as
          each day&rsquo;s prices became available. Charts draw the backtest part dashed over a
          shaded area and label both parts; an index that has not been published yet is entirely a
          backtest. When there is not enough price history to calculate an index, it shows &ldquo;No
          track record yet&rdquo; instead of a number.
        </p>
        <Disclaimer preset="backtest" />
      </LongformSection>

      <LongformSection id="currency" title="Currency conversion">
        <p>
          Each index is expressed in one currency, chosen when it is created. Prices of companies
          that trade in another currency are converted every day at that day&rsquo;s exchange rate,
          or the most recent earlier rate when none is published for the day. The index therefore
          moves with exchange rates as well as share prices; no currency hedging is applied.
        </p>
        <Formula>
          {`price in index currency = local closing price × exchange rate
e.g. €40.00 × 1.08 USD per EUR = $43.20`}
        </Formula>
        <p>
          A company whose currency cannot be converted because no exchange rates are available is
          left out, and its weight is spread proportionally over the others.
        </p>
      </LongformSection>

      <LongformSection id="returns-and-rounding" title="Returns and rounding">
        <p>
          Period returns (1D, 1W, 1M, 3M, 6M, YTD, 1Y, 5Y and all time) compare the latest value
          with the last value on or before the look-back date. When an index&rsquo;s history is
          shorter than the period, the return is shown as &ldquo;—&rdquo;, never estimated.
        </p>
        <p>
          The calculation uses unrounded numbers throughout. Only the display is rounded: levels and
          returns to two decimals, and weights to two decimals with the largest-remainder method, so
          that the weights on screen always add up to exactly 100.00%. Three equal weights, for
          example, are shown as 33.33%, 33.33% and 33.34%.
        </p>
      </LongformSection>

      <LongformSection id="index-types" title="Curated and rules-based indices">
        <p>
          Every index on Indexator today is <strong>curated</strong>: its creator picks the
          companies and the weights, and changes them by publishing a new version.
        </p>
        <p>
          <strong>Rules-based</strong> indices, which select companies automatically from written
          criteria, are planned but not available yet. When they arrive, their criteria will have to
          be explicit and auditable, and the same calculation described on this page will apply to
          whatever the rules select.
        </p>
      </LongformSection>

      <LongformSection id="evidence" title="Claims about people">
        <p>
          Some indices are built around a fact about the people behind a company, such as who leads
          it or how old its founders were. Such a claim is never inferred from a name, a photo or
          anything else. It is only shown when the creator has cited a source for it, and it is
          displayed next to the company together with that source and the date it was checked.
        </p>
        <p>
          Facts like these change: a chief executive leaves, a company merges. A cited claim is
          correct as of its check date, not necessarily today. If you spot one that is out of date,
          tell the creator in the index&rsquo;s comments.
        </p>
      </LongformSection>

      <LongformSection id="limitations" title="Limitations">
        <ul>
          <li>
            No costs are included: no trading costs, fees, spreads, taxes or dividend withholding. A
            real portfolio following the same rules would have done differently.
          </li>
          <li>
            The calculation assumes fractional holdings and that every change happens exactly at the
            closing price.
          </li>
          <li>
            Only end-of-day prices are used, and they may be delayed. See{" "}
            <Link href="/about/data" className="link">
              where the numbers come from
            </Link>
            .
          </li>
          <li>
            A company that stops trading keeps its last price until the creator removes it, and the
            index is flagged once a company has had no new price for a long time.
          </li>
        </ul>
        <Disclaimer withLink />
      </LongformSection>
    </Longform>
  );
}
