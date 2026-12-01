import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Plus, Shapes } from "lucide-react";
import { Suspense } from "react";

import { authHref, createWithCompanyHref, IndexCard, IndexCardSkeleton } from "@/components/index";
import { PageSection } from "@/components/layout";
import {
  Badge,
  Button,
  Card,
  DataBadge,
  Delta,
  Disclaimer,
  EmptyState,
  ErrorState,
  SectionHeader,
  Skeleton,
  SkeletonText,
  Stat,
} from "@/components/ui";
import { getViewer } from "@/lib/auth";
import { colorFromSeed } from "@/lib/domain/colors";
import { countryName } from "@/lib/domain/countries";
import { getCurrency } from "@/lib/domain/currencies";
import { getExchange } from "@/lib/domain/exchanges";
import { getSecurityIndexMemberships } from "@/lib/indices";
import {
  getMarketData,
  getSecurityBySymbol,
  isSelectableForIndex,
  MARKET_HISTORY_START,
  toSecurityRef,
  type SecurityListItem,
} from "@/lib/market";
import {
  formatDate,
  formatMarketCap,
  formatPrice,
  formatSignedNumber,
  formatWeight,
} from "@/lib/utils/format";

import { PriceChart } from "./price-chart";

const LEGAL_FORMS = new Set([
  "inc",
  "corp",
  "corporation",
  "co",
  "company",
  "ltd",
  "limited",
  "plc",
  "sa",
  "ag",
  "se",
  "nv",
  "asa",
  "ab",
  "spa",
  "holdings",
  "holding",
  "group",
  "the",
]);

/** Two letters for the company tile: initials of the first two words, or the first two letters. */
export function companyMonogram(name: string): string {
  const all = name
    .replace(/[^\p{L}\p{N} ]/gu, " ")
    .split(/\s+/)
    .filter(Boolean);
  // "NVIDIA Corporation" reads as NV, not NC: legal-form words carry no identity.
  const meaningful = all.filter((word) => !LEGAL_FORMS.has(word.toLowerCase()));
  const words = meaningful.length > 0 ? meaningful : all;
  const letters = words.length > 1 ? words[0][0] + words[1][0] : (words[0] ?? "?").slice(0, 2);
  return letters.toUpperCase();
}

/** The security for a `TICKER.MIC` route segment, or `null`. Reads after a request-time marker. */
export async function findCompany(rawSymbol: string): Promise<SecurityListItem | null> {
  await connection();
  let symbol: string;
  try {
    symbol = decodeURIComponent(rawSymbol);
  } catch {
    return null;
  }
  if (!/^[A-Za-z0-9.\-]{3,24}$/.test(symbol)) return null;
  return getSecurityBySymbol(symbol);
}

/* ------------------------------------ header ------------------------------------ */

function CompanyHeader({ security }: { security: SecurityListItem }) {
  const { company, exchange } = security;
  const currency = getCurrency(security.currency);
  return (
    <header className="flex flex-col gap-5 sm:flex-row sm:items-center sm:gap-6">
      <span
        aria-hidden
        data-index-color={colorFromSeed(company.slug)}
        className="flex size-16 shrink-0 items-center justify-center rounded-xl bg-ix-subtle font-mono text-xl font-semibold text-ix-ink lg:size-20 lg:text-2xl"
      >
        {companyMonogram(company.name)}
      </span>
      <div className="flex min-w-0 flex-col gap-2">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-ink-secondary">
          <span className="font-mono font-medium text-ink">{security.ticker}</span>
          <span aria-hidden>·</span>
          <span>
            {exchange.name} <span className="text-ink-tertiary">({exchange.code})</span>
          </span>
          {security.type === "etf" ? <Badge size="sm">ETF</Badge> : null}
          {security.isActive ? null : (
            <Badge size="sm" variant="warning">
              No longer trading
            </Badge>
          )}
        </p>
        <h1 className="display-md text-balance text-ink lg:display-lg">{company.name}</h1>
        <ul
          aria-label="Classification"
          className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-ink-secondary"
        >
          <li>
            {company.sector}
            {company.industry ? (
              <span className="text-ink-tertiary"> / {company.industry}</span>
            ) : null}
          </li>
          <li>{countryName(company.country)}</li>
          <li>
            Trades in {security.currency}
            {currency ? <span className="text-ink-tertiary"> ({currency.name})</span> : null}
          </li>
        </ul>
      </div>
    </header>
  );
}

/* ------------------------------------- facts ------------------------------------- */

function CompanyFacts({ security }: { security: SecurityListItem }) {
  const { company } = security;
  const rows: { term: string; detail: React.ReactNode }[] = [];
  if (company.foundedYear) rows.push({ term: "Founded", detail: String(company.foundedYear) });
  if (security.listedSince)
    rows.push({ term: "Listed since", detail: formatDate(security.listedSince, "long") });
  rows.push({ term: "Symbol", detail: <span className="font-mono">{security.symbol}</span> });
  if (company.aliases.length > 0)
    rows.push({ term: "Also known as", detail: company.aliases.join(", ") });

  return (
    <Card padding="lg" className="flex flex-col gap-4">
      <h2 id="facts-title" className="heading-md text-ink">
        Facts on file
      </h2>
      {company.description ? (
        <p className="text-sm leading-6 text-ink-secondary">{company.description}</p>
      ) : null}
      <dl className="flex flex-col divide-y divide-line border-t border-line">
        {rows.map((row) => (
          <div key={row.term} className="flex justify-between gap-4 py-2.5 text-sm">
            <dt className="shrink-0 text-ink-tertiary">{row.term}</dt>
            <dd className="min-w-0 text-right break-words text-ink">{row.detail}</dd>
          </div>
        ))}
      </dl>
      <p className="text-xs leading-5 text-ink-tertiary">
        Reference details are informational and may be out of date.{" "}
        <Link href="/about/data#reference-facts" className="link">
          About the data
        </Link>
      </p>
    </Card>
  );
}

function StartIndexCard({ security }: { security: SecurityListItem }) {
  if (!isSelectableForIndex(security)) {
    return (
      <Card tone="sunken" padding="lg" className="flex flex-col gap-2">
        <h2 className="heading-sm text-ink">Used as a benchmark proxy</h2>
        <p className="text-sm leading-6 text-ink-secondary">
          Exchange-traded funds stand in for market benchmarks on Indexator and cannot be added to
          an index.{" "}
          <Link href="/about/data#benchmarks" className="link">
            Why ETF proxies
          </Link>
        </p>
      </Card>
    );
  }
  return (
    <Card tone="sunken" padding="lg" className="flex flex-col gap-3">
      <h2 className="heading-sm text-ink">Start an index with this company</h2>
      <p className="text-sm leading-6 text-ink-secondary">
        Have an idea that includes {security.ticker}? Build your own index around it: pick the
        companies, set the weights, and track how the idea moves.
      </p>
      <Button asChild leadingIcon={<Plus />} className="self-start">
        <Link href={createWithCompanyHref(security.symbol)}>Start an index</Link>
      </Button>
    </Card>
  );
}

/* ------------------------------------- price ------------------------------------- */

async function PriceRegion({ security }: { security: SecurityListItem }) {
  const market = getMarketData();
  const ref = toSecurityRef(security);
  const timeZone = getExchange(security.mic)?.timezone ?? "UTC";

  let loaded;
  try {
    const latest = await market.latestTradingDate();
    const from =
      security.listedSince && security.listedSince > MARKET_HISTORY_START
        ? security.listedSince
        : MARKET_HISTORY_START;
    const [bars, quotes, intraday] = await Promise.all([
      market.getBars([ref], { from, to: latest }),
      market.getQuotes([ref]),
      market.getIntraday(ref),
    ]);
    loaded = {
      bars: bars.get(security.id) ?? [],
      quote: quotes.get(security.id) ?? null,
      intraday,
    };
  } catch (error) {
    console.error(error);
    return (
      <ErrorState
        title="Prices could not be loaded"
        body="The price source did not answer. The company facts are still shown; try again in a moment."
        action={
          <Button asChild variant="outline">
            <Link href={`/stocks/${security.symbol}`}>Try again</Link>
          </Button>
        }
      />
    );
  }

  const { bars, quote, intraday } = loaded;
  const provenance = market.provenance(quote?.asOf ?? null);
  const sourceBadge = provenance.isDemo ? (
    <DataBadge kind="demo" short size="sm" />
  ) : provenance.delayMinutes ? (
    <DataBadge kind="delayed" delayMinutes={provenance.delayMinutes} short size="sm" />
  ) : null;

  const caption = (
    <span className="flex flex-wrap items-center gap-2 text-xs text-ink-tertiary">
      {sourceBadge}
      <span>
        Closing prices in {security.currency}, adjusted for splits
        {provenance.asOf ? ` · as of ${formatDate(provenance.asOf)}` : ""}
      </span>
    </span>
  );

  return (
    <div className="flex flex-col gap-5">
      <div
        role="group"
        aria-label="Latest price"
        className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3"
      >
        <Stat
          label="Last close"
          value={quote ? formatPrice(quote.price, quote.currency) : "—"}
          sub={quote ? formatDate(quote.asOf) : "No price yet"}
          badge={sourceBadge}
        />
        <Stat
          label="1D change"
          value={<Delta value={quote?.changePct ?? null} size="lg" className="text-2xl" />}
          sub={quote ? formatSignedNumber(quote.change) : undefined}
        />
        <Stat
          label="Market cap"
          value={formatMarketCap(quote?.marketCap ?? null, security.currency)}
          sub={quote?.marketCap == null ? "Share count unknown" : "Shares × last close"}
          className="col-span-2 sm:col-span-1"
        />
      </div>
      <PriceChart
        ticker={security.ticker}
        companyName={security.company.name}
        currency={security.currency}
        points={bars.map((bar) => ({ date: bar.date, value: bar.close }))}
        intraday={intraday?.map((point) => ({ time: point.time, value: point.price })) ?? null}
        timeZone={timeZone}
        caption={caption}
      />
      <Disclaimer preset={provenance.isDemo ? "demo" : "standing"} withLink />
    </div>
  );
}

function PriceRegionSkeleton() {
  return (
    <div className="flex flex-col gap-5" aria-busy="true" aria-label="Loading prices">
      <div className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3">
        {[0, 1, 2].map((key) => (
          <div key={key} className="flex flex-col gap-2">
            <Skeleton className="h-3 w-16" />
            <Skeleton className="h-7 w-28" />
          </div>
        ))}
      </div>
      <Skeleton className="h-9 w-full max-w-md" />
      <Skeleton className="h-64 w-full lg:h-80" />
    </div>
  );
}

/* ---------------------------------- memberships ---------------------------------- */

async function MembershipsRegion({ security }: { security: SecurityListItem }) {
  const viewer = await getViewer();
  const memberships = await getSecurityIndexMemberships(security.id, viewer, { limit: 24 });

  if (memberships.length === 0) {
    return (
      <EmptyState
        framed
        size="sm"
        icon={<Shapes aria-hidden />}
        title="Not in any index yet"
        body={
          isSelectableForIndex(security)
            ? `No index you can see includes ${security.company.name}. Be the first to build one around it.`
            : "Exchange-traded funds are used as benchmark proxies and are not part of indices."
        }
        action={
          isSelectableForIndex(security) ? (
            <Button asChild variant="outline" leadingIcon={<Plus />}>
              <Link
                href={
                  viewer
                    ? createWithCompanyHref(security.symbol)
                    : authHref("/sign-up", createWithCompanyHref(security.symbol))
                }
              >
                Start an index
              </Link>
            </Button>
          ) : (
            <Button asChild variant="outline">
              <Link href="/explore">Explore indices</Link>
            </Button>
          )
        }
      />
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <ul className="flex flex-col gap-2">
        {memberships.map(({ index, targetWeight, currentWeight }) => (
          <li key={index.id} className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
            <IndexCard
              index={index}
              variant="compact"
              signedIn={viewer !== null}
              headingLevel="h3"
              className="min-w-0 flex-1"
            />
            <p className="flex shrink-0 items-baseline gap-2 px-1 text-sm sm:w-36 sm:flex-col sm:items-end sm:gap-0.5 sm:px-0">
              <span className="font-mono font-medium text-ink tabular-nums">
                {formatWeight(currentWeight ?? targetWeight)}
              </span>
              <span className="text-xs text-ink-tertiary">
                {currentWeight === null
                  ? "target weight"
                  : `weight now · target ${formatWeight(targetWeight)}`}
              </span>
              {index.stats ? (
                <span className="flex items-center gap-1.5 text-xs text-ink-tertiary sm:mt-1">
                  <DataBadge kind="total-return" short size="sm" />
                  {index.currency !== security.currency ? (
                    <span title={`Index figures in ${index.currency}`}>
                      Index in {index.currency}
                    </span>
                  ) : null}
                </span>
              ) : null}
            </p>
          </li>
        ))}
      </ul>
      <Disclaimer preset="backtest" />
    </div>
  );
}

function MembershipsSkeleton() {
  return (
    <div className="flex flex-col gap-2" aria-busy="true" aria-label="Loading indices">
      {[0, 1, 2].map((key) => (
        <IndexCardSkeleton key={key} variant="compact" />
      ))}
    </div>
  );
}

/* -------------------------------------- page -------------------------------------- */

/** `/stocks/[symbol]`: reads the route param, answers 404 for an unknown symbol. */
export async function CompanyPage({ params }: { params: Promise<{ symbol: string }> }) {
  const { symbol } = await params;
  const security = await findCompany(symbol);
  if (!security) notFound();

  return (
    <>
      <CompanyHeader security={security} />
      <div className="flex flex-col gap-section lg:grid lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start lg:gap-x-10">
        <PageSection aria-labelledby="price-title" className="lg:col-start-1">
          <SectionHeader headingId="price-title" title="Price" />
          <Suspense fallback={<PriceRegionSkeleton />}>
            <PriceRegion security={security} />
          </Suspense>
        </PageSection>
        <aside
          aria-labelledby="facts-title"
          className="flex flex-col gap-4 lg:col-start-2 lg:row-span-2 lg:row-start-1"
        >
          <CompanyFacts security={security} />
          <StartIndexCard security={security} />
        </aside>
        <PageSection aria-labelledby="memberships-title" className="lg:col-start-1">
          <SectionHeader
            headingId="memberships-title"
            title="Indices that include this company"
            description="Its weight in each index you can see."
          />
          <Suspense fallback={<MembershipsSkeleton />}>
            <MembershipsRegion security={security} />
          </Suspense>
        </PageSection>
      </div>
    </>
  );
}

/** The footprint of the company page while the symbol resolves. */
export function CompanyPageSkeleton() {
  return (
    <div className="flex flex-col gap-section" aria-busy="true" aria-label="Loading company">
      <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:gap-6">
        <Skeleton className="size-16 rounded-xl lg:size-20" />
        <div className="flex flex-1 flex-col gap-3">
          <Skeleton className="h-4 w-40" />
          <Skeleton className="h-10 w-72 max-w-full" />
          <Skeleton className="h-4 w-56 max-w-full" />
        </div>
      </div>
      <div className="flex flex-col gap-section lg:grid lg:grid-cols-[minmax(0,1fr)_20rem] lg:gap-x-10">
        <PriceRegionSkeleton />
        <div className="flex flex-col gap-3">
          <SkeletonText lines={6} />
        </div>
      </div>
    </div>
  );
}
