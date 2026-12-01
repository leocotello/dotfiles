import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { ArrowRight, Compass, FlaskConical, Globe2, Link2, Plus } from "lucide-react";

import { AllocationBar } from "@/components/charts";
import { authHref, IndexCard, IndexCardSkeleton, IndexCover } from "@/components/index";
import { PageContainer } from "@/components/layout/page";
import { Badge, Button, Card, EmptyState } from "@/components/ui";
import { isDemoLoginEnabled } from "@/lib/auth";
import type { IndexColor } from "@/lib/domain/colors";
import { getIndexDetail } from "@/lib/indices";
import { getProviderInfo } from "@/lib/market";
import { cn } from "@/lib/utils/cn";

import { loadHeroExample } from "./data";
import {
  CategoriesSection,
  EditorPicksSection,
  IndexOfTheDaySection,
  TrendingSection,
} from "./sections";

/** The face of `/` for visitors who are not signed in. Sections stream independently. */
export function GuestLanding() {
  return (
    <PageContainer>
      <Hero />
      <HowItWorks />
      <IndexOfTheDaySection viewerId={null} />
      <TrendingSection viewerId={null} />
      <EditorPicksSection viewerId={null} excludeHero />
      <CategoriesSection />
      <WhatItIs isDemo={getProviderInfo().isDemo} />
    </PageContainer>
  );
}

/* -------------------------------------- hero ------------------------------------- */

function Hero() {
  return (
    <section aria-labelledby="home-hero" className="flex flex-col gap-8 lg:gap-10">
      <div className="flex max-w-3xl flex-col gap-5">
        <h1 id="home-hero" className="display-2xl text-balance text-ink">
          Your ideas. Your indices.
        </h1>
        <p className="max-w-2xl text-lg text-pretty text-ink-secondary">
          Indexator lets you build a basket of public companies around an idea, track it like an
          index, and share it with anyone.
        </p>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <Button asChild size="lg" leadingIcon={<Plus aria-hidden />}>
            <Link href={authHref("/sign-up", "/create")}>Create your first index</Link>
          </Button>
          <Button asChild size="lg" variant="outline" leadingIcon={<Compass aria-hidden />}>
            <Link href="/explore">Explore indices</Link>
          </Button>
        </div>
        {isDemoLoginEnabled() ? (
          <p className="flex items-center gap-2 text-sm text-ink-secondary">
            <FlaskConical aria-hidden className="size-4 shrink-0 text-ink-tertiary" />
            <span>
              Just looking?{" "}
              <Link href="/sign-in" className="link">
                Try the demo account
              </Link>
              , no sign-up needed.
            </span>
          </p>
        ) : null}
      </div>
      <Suspense fallback={<IndexCardSkeleton variant="feature" />}>
        <HeroExample />
      </Suspense>
    </section>
  );
}

async function HeroExample() {
  await connection();
  const example = await loadHeroExample();
  if (!example) {
    return (
      <EmptyState
        framed
        size="sm"
        title="No public indices yet"
        body="Be the first: name an idea, pick the companies and publish it."
        action={
          <Button asChild>
            <Link href={authHref("/sign-up", "/create")}>Create your first index</Link>
          </Button>
        }
      />
    );
  }
  const detail = await getIndexDetail(example.slug, null);
  return (
    <IndexCard
      variant="feature"
      index={example}
      signedIn={false}
      excerpt={detail?.thesis || null}
      eyebrow={<span className="eyebrow text-ink">An example index</span>}
    />
  );
}

/* --------------------------------- how it works ---------------------------------- */

const COVER_CHOICES: { icon: string; color: IndexColor }[] = [
  { icon: "bot", color: "cobalt" },
  { icon: "rocket", color: "violet" },
  { icon: "leaf", color: "emerald" },
  { icon: "heart-pulse", color: "rose" },
];

const EXAMPLE_COMPANIES = [
  { ticker: "ISRG", name: "Intuitive Surgical", venue: "Nasdaq" },
  { ticker: "ABBN", name: "ABB", venue: "SIX Swiss" },
  { ticker: "6954", name: "Fanuc", venue: "Tokyo" },
];

const EXAMPLE_WEIGHTS = [
  { key: "ISRG", label: "ISRG", value: 0.4 },
  { key: "ABBN", label: "ABBN", value: 0.35 },
  { key: "6954", label: "6954", value: 0.25 },
];

function HowItWorks() {
  return (
    <section aria-labelledby="home-how" className="flex flex-col gap-4 lg:gap-5">
      <h2 id="home-how" className="heading-lg text-ink">
        How it works
      </h2>
      <ol className="grid gap-4 md:grid-cols-3">
        <Step
          number={1}
          title="Name the idea"
          body="Give your theme a name, a short description, an icon and a colour."
        >
          <div className="flex items-center gap-2">
            {COVER_CHOICES.map((choice, position) => (
              <IndexCover
                key={choice.icon}
                icon={choice.icon}
                color={choice.color}
                size="md"
                className={cn(
                  position === 0 && "ring-2 ring-accent ring-offset-2 ring-offset-surface",
                )}
              />
            ))}
          </div>
          <p className="display-xs text-ink">The Robotics Index</p>
        </Step>
        <Step
          number={2}
          title="Pick companies"
          body="Search hundreds of listed companies by name or ticker and add between 2 and 50."
        >
          <ul className="flex flex-col divide-y divide-line">
            {EXAMPLE_COMPANIES.map((company) => (
              <li
                key={company.ticker}
                className="flex items-center gap-3 py-2 first:pt-0 last:pb-0"
              >
                <span className="min-w-12 rounded-md bg-fill px-1.5 py-0.5 text-center font-mono text-xs text-ink">
                  {company.ticker}
                </span>
                <span className="min-w-0 flex-1 truncate text-sm text-ink">{company.name}</span>
                <span className="text-xs text-ink-tertiary">{company.venue}</span>
              </li>
            ))}
          </ul>
        </Step>
        <Step
          number={3}
          title="Weight, publish and share"
          body="Choose equal, custom or market-cap weights, publish, and send the link to anyone."
        >
          <AllocationBar
            data={EXAMPLE_WEIGHTS}
            label="Example weights"
            keepOrder
            showLegend={false}
          />
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline" icon={<Globe2 aria-hidden />}>
              Public
            </Badge>
            <span className="inline-flex min-w-0 items-center gap-1.5 text-sm text-ink-secondary">
              <Link2 aria-hidden className="size-4 shrink-0" />
              <span className="truncate font-mono text-xs">/i/the-robotics-index</span>
            </span>
          </div>
        </Step>
      </ol>
    </section>
  );
}

function Step({
  number,
  title,
  body,
  children,
}: {
  number: number;
  title: string;
  body: string;
  children: React.ReactNode;
}) {
  return (
    <li className="min-w-0">
      <Card padding="md" className="flex h-full flex-col gap-4">
        <div
          aria-hidden
          className="flex min-h-32 flex-col justify-center gap-3 rounded-lg border border-line bg-sunken/60 p-4"
        >
          {children}
        </div>
        <div className="flex flex-col gap-1.5">
          <h3 className="flex items-baseline gap-2 heading-md text-ink">
            <span className="font-mono text-sm text-accent-ink">{number}</span>
            {title}
          </h3>
          <p className="text-sm text-pretty text-ink-secondary">{body}</p>
        </div>
      </Card>
    </li>
  );
}

/* ---------------------------------- what it is ----------------------------------- */

function WhatItIs({ isDemo }: { isDemo: boolean }) {
  return (
    <section
      aria-labelledby="home-what"
      className="flex flex-col gap-5 rounded-xl border border-line bg-sunken/60 p-5 sm:p-7"
    >
      <h2 id="home-what" className="heading-lg text-ink">
        What Indexator is, and is not
      </h2>
      <div className="grid gap-5 md:grid-cols-2">
        <div className="flex flex-col gap-2">
          <h3 className="heading-sm text-ink">It is</h3>
          <ul className="flex list-disc flex-col gap-1.5 pl-5 text-sm text-ink-secondary">
            <li>
              A place to group public companies around an idea and follow how that idea moves.
            </li>
            <li>Open about its method: every index shows its rules, weights and data source.</li>
            <li>
              Social: follow creators, save indices and build on other people&apos;s ideas with
              credit.
            </li>
          </ul>
        </div>
        <div className="flex flex-col gap-2">
          <h3 className="heading-sm text-ink">It is not</h3>
          <ul className="flex list-disc flex-col gap-1.5 pl-5 text-sm text-ink-secondary">
            <li>A fund, a regulated benchmark or anything you can invest in.</li>
            <li>Investment advice or a recommendation to buy or sell anything.</li>
            <li>
              A forecast: past figures, real or simulated, say nothing certain about the future.
            </li>
          </ul>
        </div>
      </div>
      {isDemo ? (
        <p className="text-sm text-pretty text-ink-secondary">
          <span className="font-medium text-ink">Running on demo data.</span> Prices and performance
          here are simulated for illustration and clearly labelled; company names, tickers and
          exchanges are real.{" "}
          <Link href="/about/data" className="inline-flex items-center gap-1 link">
            About the data
            <ArrowRight aria-hidden className="size-3.5" />
          </Link>
        </p>
      ) : (
        <p className="text-sm text-ink-secondary">
          <Link href="/about/data" className="link">
            Where our data comes from
          </Link>
        </p>
      )}
    </section>
  );
}
