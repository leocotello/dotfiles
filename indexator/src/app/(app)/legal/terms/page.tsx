import type { Metadata } from "next";
import Link from "next/link";

import { Longform, LongformSection, TemplateNotice, type TocItem } from "@/components/content";

import { LEGAL_UPDATED } from "../updated";

export const metadata: Metadata = {
  title: "Terms of use",
  description:
    "The rules for using Indexator: your account, what you publish, acceptable use, the data shown and the limits of the service.",
  alternates: { canonical: "/legal/terms" },
};

const TOC: readonly TocItem[] = [
  { id: "service", label: "The service" },
  { id: "account", label: "Your account" },
  { id: "content", label: "What you publish" },
  { id: "acceptable-use", label: "Acceptable use" },
  { id: "data", label: "Market data" },
  { id: "plans", label: "Plans and pricing" },
  { id: "availability", label: "Availability and changes" },
  { id: "liability", label: "Liability" },
  { id: "ending", label: "Ending your use" },
];

export default function TermsPage() {
  return (
    <Longform
      eyebrow="Legal"
      title="Terms of use"
      description="The ground rules for using Indexator. By creating an account or using the service you agree to them."
      toc={TOC}
      notice={<TemplateNotice updated={LEGAL_UPDATED} />}
    >
      <LongformSection id="service" title="The service">
        <p>
          Indexator lets you build indices from publicly traded companies, track how they would have
          moved, and share, follow, compare and discuss them with others. It is an information and
          discussion tool. It is not a broker, an investment adviser or a fund, and the{" "}
          <Link href="/legal/disclaimer" className="link">
            disclaimer
          </Link>{" "}
          forms part of these terms.
        </p>
      </LongformSection>

      <LongformSection id="account" title="Your account">
        <ul>
          <li>
            You can browse public indices without an account. Creating, following, saving, liking
            and commenting need one, opened with an email address and password or through Google or
            GitHub where those are offered.
          </li>
          <li>
            Give accurate information and keep your password to yourself. You are responsible for
            what happens under your account.
          </li>
          <li>
            Your username and display name must not impersonate another person or organisation.
          </li>
          <li>
            The shared demo account is for trying Indexator out. Anyone can use it, so do not put
            anything personal in it; some of its settings cannot be changed and it cannot be
            deleted.
          </li>
        </ul>
      </LongformSection>

      <LongformSection id="content" title="What you publish">
        <p>
          Your indices, their names, descriptions and theses, your profile and your comments are
          yours. A private index or a draft is visible only to you. When you make something public,
          you allow Indexator to store it, show it to anyone, include it in search and discovery,
          and show it in preview cards where it is shared, for as long as it stays public.
        </p>
        <p>
          Other users may duplicate a public index to build their own version; the copy links back
          to yours while yours remains public. Copies others have already made stay theirs if you
          later change or delete your index.
        </p>
        <p>
          You are responsible for what you publish. Claims about people behind a company, such as
          who leads it, must be supported by a cited source, as explained in the{" "}
          <Link href="/about/methodology#evidence" className="link">
            methodology
          </Link>
          .
        </p>
      </LongformSection>

      <LongformSection id="acceptable-use" title="Acceptable use">
        <p>Do not use Indexator to:</p>
        <ul>
          <li>
            present an index as an investment product, solicit money for it, or promise returns;
          </li>
          <li>
            spread false or misleading information about companies or people, or manipulate markets;
          </li>
          <li>harass, threaten or abuse anyone, or post hateful or illegal content;</li>
          <li>post spam, advertising or links designed to deceive;</li>
          <li>
            break or probe the service, get around its limits, scrape it at scale, or access other
            people&rsquo;s private indices or accounts.
          </li>
        </ul>
        <p>Content or accounts that break these rules may be removed or suspended.</p>
      </LongformSection>

      <LongformSection id="data" title="Market data">
        <p>
          Prices and other market figures come from the data source described in{" "}
          <Link href="/about/data" className="link">
            about the data
          </Link>
          . While Indexator runs on demo data, they are simulated. Data from a licensed provider is
          shown for your personal use only and may not be copied or redistributed beyond what the
          service itself offers, such as the CSV export of an index you can see.
        </p>
      </LongformSection>

      <LongformSection id="plans" title="Plans and pricing">
        <p>
          Every feature is free today. Paid plans are described on the{" "}
          <Link href="/plans" className="link">
            plans page
          </Link>{" "}
          as planned; none can be bought yet. If that changes, the price and what it includes will
          be shown before anything is charged, and these terms will be updated first.
        </p>
      </LongformSection>

      <LongformSection id="availability" title="Availability and changes">
        <p>
          Indexator is provided as it is and as available. Features may change, and the service may
          be interrupted or discontinued. When these terms change in a way that matters, the change
          will be announced in the app before it takes effect.
        </p>
      </LongformSection>

      <LongformSection id="liability" title="Liability">
        <p>
          To the extent the law allows, Indexator is not liable for losses arising from decisions
          made using information shown on the service, from errors or delays in data, or from
          content published by other users. Nothing in these terms limits rights you have under
          consumer law that cannot be limited.
        </p>
      </LongformSection>

      <LongformSection id="ending" title="Ending your use">
        <p>
          You can stop using Indexator at any time and delete your account in{" "}
          <Link href="/settings" className="link">
            Settings
          </Link>
          . Deleting it removes your profile, indices, comments, collections and activity, as
          described in the{" "}
          <Link href="/legal/privacy" className="link">
            privacy notice
          </Link>
          .
        </p>
      </LongformSection>
    </Longform>
  );
}
