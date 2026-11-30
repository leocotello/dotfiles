import type { Metadata } from "next";
import Link from "next/link";

import { Longform, LongformSection, TemplateNotice, type TocItem } from "@/components/content";

import { LEGAL_UPDATED } from "../updated";

export const metadata: Metadata = {
  title: "Disclaimer",
  description:
    "Indexator is not investment advice. User-created indices are thematic baskets, not funds or investable products, and backtests are hypothetical.",
  alternates: { canonical: "/legal/disclaimer" },
};

const TOC: readonly TocItem[] = [
  { id: "no-advice", label: "Not investment advice" },
  { id: "not-a-product", label: "Not a fund or product" },
  { id: "performance", label: "Backtests and past performance" },
  { id: "data", label: "Data accuracy" },
  { id: "no-fiduciary", label: "No fiduciary relationship" },
  { id: "user-content", label: "User-generated content" },
];

export default function DisclaimerPage() {
  return (
    <Longform
      eyebrow="Legal"
      title="Disclaimer"
      description="What Indexator is, and what it is not. Please read this before relying on anything you see here."
      toc={TOC}
      notice={<TemplateNotice updated={LEGAL_UPDATED} />}
    >
      <LongformSection id="no-advice" title="Not investment advice">
        <p>
          Indexator is a place to build, track and share ideas about groups of publicly traded
          companies. Nothing on it is investment, financial, legal or tax advice, and nothing on it
          is a recommendation or an offer to buy or sell any security.
        </p>
        <p>
          Indices, charts, figures and comments are general information. They do not take your
          circumstances, objectives or financial situation into account. Before making any
          investment decision, do your own research and consider speaking to a qualified adviser.
        </p>
      </LongformSection>

      <LongformSection
        id="not-a-product"
        title="Thematic baskets, not funds or investable products"
      >
        <p>
          An index on Indexator is a user-created thematic basket of stocks, calculated for
          information and discussion. It is not a regulated benchmark, a fund, an exchange-traded
          product or any other investable product, and you cannot invest in it through Indexator.
          Benchmarks shown for comparison are tracked through ETF proxies and are not the official
          index levels.
        </p>
      </LongformSection>

      <LongformSection id="performance" title="Backtests and past performance">
        <p>
          Values dated before an index was published are a hypothetical backtest: they show how
          today&rsquo;s composition and rules would have behaved on past prices, chosen with the
          benefit of hindsight. They are not results anyone achieved and are not indicative of
          future results.
        </p>
        <p>
          Past performance, whether real or simulated, does not reliably predict future performance.
          Calculated performance excludes costs, fees and taxes. The value of real investments can
          go down as well as up.
        </p>
      </LongformSection>

      <LongformSection id="data" title="Data accuracy">
        <p>
          Market data may be delayed, incomplete or wrong, and while Indexator runs on demo data,
          prices and performance are simulated and do not reflect real markets. Company reference
          facts may be out of date. See{" "}
          <Link href="/about/data" className="link">
            about the data
          </Link>{" "}
          for the current source and its limits, and{" "}
          <Link href="/about/methodology" className="link">
            how indices are calculated
          </Link>
          .
        </p>
      </LongformSection>

      <LongformSection id="no-fiduciary" title="No fiduciary relationship">
        <p>
          Using Indexator, following an index or a creator, or reading anything published here does
          not create an adviser–client, broker–client or any other fiduciary relationship between
          you and Indexator or any of its users.
        </p>
      </LongformSection>

      <LongformSection id="user-content" title="User-generated content">
        <p>
          Indices, names, descriptions, theses and comments are written by the people who publish
          them. They express their authors&rsquo; views, not Indexator&rsquo;s, and Indexator does
          not check them before they appear. Creators are not vetted as experts, and each is
          responsible for what they publish under the{" "}
          <Link href="/legal/terms" className="link">
            terms of use
          </Link>
          .
        </p>
      </LongformSection>
    </Longform>
  );
}
