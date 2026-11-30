import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { Logo } from "@/components/brand/logo";
import {
  AllocationBar,
  ChartFrame,
  ContributionBars,
  DonutChart,
  Sparkline,
  WeightBars,
} from "@/components/charts";
import { ThemeToggle } from "@/components/layout/theme-client";
import { DataBadge, Delta } from "@/components/ui";
import { env } from "@/lib/config/env";
import { formatIndexLevel } from "@/lib/utils/format";

import {
  AllocationEditorDemo,
  BenchmarkPerformanceDemo,
  ComparePerformanceDemo,
  HeroPerformanceDemo,
  NarrowPerformanceDemo,
  StatePerformanceDemos,
  YoungPerformanceDemo,
} from "./demos";
import {
  companies,
  companyShares,
  contributionRows,
  countryShares,
  sectorShares,
  sparklines,
  weightRows,
} from "./fixtures";

export const metadata: Metadata = { title: "Charts", robots: { index: false } };

const SECTIONS = [
  ["performance", "Performance"],
  ["states", "States"],
  ["sparkline", "Sparkline"],
  ["donut", "Donut"],
  ["allocation", "Allocation bar"],
  ["weights", "Weight bars"],
  ["contribution", "Contribution"],
] as const;

function Section({
  id,
  title,
  intro,
  children,
}: {
  id: string;
  title: string;
  intro?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section
      id={id}
      aria-labelledby={`${id}-title`}
      className="border-line flex scroll-mt-28 flex-col gap-6 border-t pt-10"
    >
      <div className="flex flex-col gap-2">
        <h2 id={`${id}-title`} className="display-sm text-ink">
          {title}
        </h2>
        {intro ? <p className="text-ink-secondary max-w-2xl text-base">{intro}</p> : null}
      </div>
      {children}
    </section>
  );
}

const demoCaption = (
  <>
    <DataBadge kind="demo" size="sm" />
    <span>Illustrative fixture data</span>
  </>
);

const SPARK_ROWS = [
  { name: "The Robotics Index", values: sparklines.up },
  { name: "Global Energy", values: sparklines.down },
  { name: "Cash-like basket", values: sparklines.flat },
  { name: "Published today", values: sparklines.single },
  { name: "Draft (no prices)", values: sparklines.empty },
];

function changeOf(values: readonly number[]): number | null {
  return values.length >= 2 ? values[values.length - 1] / values[0] - 1 : null;
}

export default function ChartsGalleryPage() {
  if (process.env.NODE_ENV === "production" && !env.ENABLE_DEV_TOOLS) notFound();

  return (
    <div className="bg-paper min-h-dvh">
      <header className="z-sticky border-line bg-paper pt-safe sticky top-0 border-b">
        <div className="px-gutter mx-auto flex h-(--topbar-h) max-w-(--content-max) items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Link
              href="/dev/styleguide"
              aria-label="Design system"
              className="focus-ring hit-area text-ink inline-flex rounded-md p-1"
            >
              <Logo height={18} title={null} />
            </Link>
            <span className="text-ink-tertiary text-sm">Charts</span>
          </div>
          <ThemeToggle />
        </div>
        <nav aria-label="Sections" className="px-gutter mx-auto max-w-(--content-max)">
          <ul className="-mx-1 flex scrollbar-none gap-1 overflow-x-auto pb-2">
            {SECTIONS.map(([id, label]) => (
              <li key={id}>
                <a
                  href={`#${id}`}
                  className="focus-ring text-ink-secondary hover:bg-fill hover:text-ink inline-flex h-8 items-center rounded-md px-2 text-sm whitespace-nowrap pointer-coarse:h-11"
                >
                  {label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
      </header>

      <main className="px-gutter mx-auto flex max-w-(--content-max) flex-col gap-14 pt-10 pb-24">
        <div className="flex flex-col gap-3">
          <p className="eyebrow text-ink-tertiary">Design system</p>
          <h1 className="display-lg text-ink">Charts</h1>
          <p className="text-ink-secondary max-w-2xl text-base">
            Hand-built SVG on the chart tokens. Every figure on this page is deterministic fixture
            data for illustration, not market data.
          </p>
        </div>

        <Section
          id="performance"
          title="Performance chart"
          intro="Hover, touch-scrub (horizontal only — the page still scrolls) or focus the plot and use the arrow keys. The backtest is dashed over a hatched region; live tracking is solid."
        >
          <HeroPerformanceDemo />
          <BenchmarkPerformanceDemo />
          <ComparePerformanceDemo />
          <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_auto]">
            <YoungPerformanceDemo />
            <NarrowPerformanceDemo />
          </div>
        </Section>

        <Section id="states" title="Loading, refetching, empty">
          <StatePerformanceDemos />
        </Section>

        <Section
          id="sparkline"
          title="Sparkline"
          intro="Server-rendered, no JavaScript. Tone comes from first → last; the accessible name says it in words."
        >
          <ChartFrame title="In a list" caption={demoCaption}>
            <ul className="divide-line flex flex-col divide-y">
              {SPARK_ROWS.map((row) => (
                <li key={row.name} className="flex items-center gap-4 py-3">
                  <span className="text-ink min-w-0 flex-1 truncate text-sm">{row.name}</span>
                  <Sparkline values={row.values} periodLabel="1 year" className="w-20 sm:w-24" />
                  <span className="flex w-24 flex-col items-end">
                    <span className="text-ink text-sm font-medium tabular-nums">
                      {formatIndexLevel(row.values.at(-1))}
                    </span>
                    <Delta value={changeOf(row.values)} size="xs" />
                  </span>
                </li>
              ))}
            </ul>
          </ChartFrame>
          <div className="flex flex-wrap items-end gap-6">
            <Sparkline values={sparklines.up} width={160} height={48} periodLabel="1 year" />
            <Sparkline
              values={sparklines.down}
              width={160}
              height={48}
              periodLabel="1 year"
              area={false}
            />
            <Sparkline
              values={sparklines.up}
              width={160}
              height={48}
              color={1}
              endDot={false}
              label="Index level, past year"
            />
          </div>
        </Section>

        <Section
          id="donut"
          title="Donut"
          intro="At most eight slices; the rest fold into Other. Hover a slice or a legend row (or focus the row) to link them."
        >
          <div className="grid gap-6 lg:grid-cols-2">
            <ChartFrame
              title="Sector allocation"
              subtitle="Share of index weight"
              caption={demoCaption}
            >
              <DonutChart label="Sector allocation" data={sectorShares} centerLabel="sectors" />
            </ChartFrame>
            <ChartFrame
              title="Country allocation"
              subtitle="By company headquarters"
              caption={demoCaption}
            >
              <DonutChart label="Country allocation" data={countryShares} centerLabel="countries" />
            </ChartFrame>
          </div>
        </Section>

        <Section id="allocation" title="Allocation bar">
          <ChartFrame
            title="Company weights"
            subtitle="Twelve constituents, folded to eight segments"
            caption={demoCaption}
          >
            <div className="flex flex-col gap-8">
              <AllocationBar label="Company weights" data={companyShares} />
              <AllocationBar label="Country exposure" data={countryShares} size="thin" />
            </div>
          </ChartFrame>
          <AllocationEditorDemo />
        </Section>

        <Section id="weights" title="Weight bars">
          <ChartFrame
            title="Constituents"
            subtitle="Sorted by weight, with the 1-day change"
            caption={demoCaption}
          >
            <WeightBars
              label="Constituent weights"
              subMono
              secondaryLabel="1D"
              rows={weightRows.map((row) => ({
                ...row,
                secondary: (
                  <Delta
                    value={companies.find((c) => c.key === row.key)?.change ?? null}
                    size="xs"
                  />
                ),
              }))}
            />
          </ChartFrame>
        </Section>

        <Section id="contribution" title="Contribution bars">
          <ChartFrame
            title="What moved the index"
            subtitle="Contribution to the 1-month return, in percentage points"
            caption={demoCaption}
          >
            <ContributionBars
              label="Contribution to 1-month return"
              rows={contributionRows}
              subMono
            />
          </ChartFrame>
        </Section>
      </main>
    </div>
  );
}
