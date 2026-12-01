import Link from "next/link";
import { ArrowRight, Plus, Search, SearchX } from "lucide-react";

import { HOME_CURRENCY } from "@/components/explore/as-of";
import { AsOfNote } from "@/components/explore/as-of-note";
import { CategoryIcon } from "@/components/explore/category-tiles";
import {
  authHref,
  createWithCompanyHref,
  IndexCover,
  IndexDataBadges,
  indexHref,
} from "@/components/index";
import { UserListItem } from "@/components/social";
import {
  Button,
  Card,
  CardLink,
  Delta,
  Disclaimer,
  EmptyState,
  ErrorState,
  Input,
  LinkTabs,
  SectionHeader,
  Skeleton,
} from "@/components/ui";
import { getViewer } from "@/lib/auth";
import { categoryName, isCategorySlug } from "@/lib/domain/categories";
import { countryName } from "@/lib/domain/countries";
import { listIndexCards } from "@/lib/indices";
import type { IndexCardData, Viewer } from "@/lib/indices/types";
import { getSearchSuggestions, parseSearchParams, searchAll } from "@/lib/search";
import type {
  SearchCategory,
  SearchCompany,
  SearchCreator,
  SearchResults,
  SearchScope,
} from "@/lib/search/types";
import { isFollowingUser } from "@/lib/social";
import { pluralize } from "@/lib/utils/format";

import { Highlight } from "./highlight";

type RawSearchParams = Record<string, string | string[] | undefined>;

/** The scopes offered as tabs (categories only appear inside "All"). */
const TABS = [
  { scope: "all", label: "All" },
  { scope: "indices", label: "Indices" },
  { scope: "companies", label: "Companies" },
  { scope: "creators", label: "Creators" },
] as const satisfies readonly { scope: SearchScope; label: string }[];

/** Per group on "All"; a single scope shows up to the search maximum. */
const ALL_LIMIT = 6;
const SCOPE_LIMIT = 20;

/** `/search?q=…[&scope=…]` */
export function searchPageHref(query: string, scope: SearchScope = "all"): string {
  const params = new URLSearchParams();
  if (query.trim()) params.set("q", query.trim());
  if (scope !== "all") params.set("scope", scope);
  const search = params.toString();
  return search ? `/search?${search}` : "/search";
}

/** Index cards for the search hits, in the search's ranking order (only what the viewer may see). */
async function cardsFor(results: SearchResults, viewer: Viewer): Promise<IndexCardData[]> {
  const ids = results.indices.map((index) => index.id);
  if (ids.length === 0) return [];
  const { items } = await listIndexCards(
    { ids, scope: "visible", limit: Math.min(60, ids.length) },
    viewer,
  );
  const byId = new Map(items.map((item) => [item.id, item]));
  return ids.flatMap((id) => byId.get(id) ?? []);
}

async function creatorsWithState(creators: SearchCreator[], viewer: Viewer) {
  return Promise.all(
    creators.map(async (creator) => ({
      ...creator,
      isSelf: viewer?.id === creator.id,
      isFollowing:
        viewer && viewer.id !== creator.id ? await isFollowingUser(viewer, creator.id) : false,
    })),
  );
}

/**
 * The full results page of universal search (reads the session and the database: render inside
 * `<Suspense fallback={<SearchViewSkeleton />}>`).
 */
export async function SearchView({ searchParams }: { searchParams: Promise<RawSearchParams> }) {
  const parsed = parseSearchParams(await searchParams);
  if (!parsed.ok) {
    return (
      <div className="flex flex-col gap-6">
        <SearchForm query="" scope="all" />
        <ErrorState
          title="That search could not be run"
          body={parsed.error}
          action={
            <Button asChild variant="outline">
              <Link href="/search">Start a new search</Link>
            </Button>
          }
        />
      </div>
    );
  }

  const { scope } = parsed.value;
  const query = parsed.value.q.trim().replace(/\s+/g, " ").slice(0, 100);
  const viewer = await getViewer();
  const signedIn = viewer !== null;

  if (!query) {
    const suggestions = await getSearchSuggestions(viewer, { limit: ALL_LIMIT });
    const cards = await cardsFor(suggestions, viewer);
    return (
      <div className="flex flex-col gap-8">
        <SearchForm query="" scope={scope} />
        <Suggestions suggestions={suggestions} cards={cards} />
      </div>
    );
  }

  const tabScope: SearchScope = scope === "categories" ? "all" : scope;
  const results = await searchAll(query, viewer, {
    scope: tabScope,
    limit: tabScope === "all" ? ALL_LIMIT : SCOPE_LIMIT,
  });
  const [cards, creators] = await Promise.all([
    cardsFor(results, viewer),
    creatorsWithState(results.creators, viewer),
  ]);
  const total =
    cards.length + results.companies.length + creators.length + results.categories.length;
  const limit = tabScope === "all" ? ALL_LIMIT : SCOPE_LIMIT;
  const moreHref = (target: SearchScope, count: number) =>
    tabScope === "all" && count >= limit ? searchPageHref(query, target) : undefined;

  return (
    <div className="flex flex-col gap-6">
      <SearchForm query={query} scope={tabScope} />
      <LinkTabs
        aria-label="Search scope"
        param="scope"
        tabs={TABS.map((tab) => ({ href: searchPageHref(query, tab.scope), label: tab.label }))}
      />
      <p aria-live="polite" className="text-sm text-ink-secondary">
        {total === 0
          ? `No matches for “${query}”.`
          : tabScope === "all"
            ? `Top matches for “${query}”.`
            : `${pluralize(total, "match", "matches")} for “${query}”.`}
      </p>

      {total === 0 ? (
        <NoResults query={query} scope={tabScope} viewer={viewer} />
      ) : (
        <div className="flex flex-col gap-10">
          {cards.length ? (
            <ResultGroup id="indices" title="Indices" href={moreHref("indices", cards.length)}>
              <ul className="grid gap-2 lg:grid-cols-2">
                {cards.map((card) => (
                  <li key={card.id} className="min-w-0">
                    <IndexResult index={card} query={query} />
                  </li>
                ))}
              </ul>
              <AsOfNote items={cards} className="mt-3" />
              <Disclaimer preset="standing" className="mt-1" />
            </ResultGroup>
          ) : null}

          {results.companies.length ? (
            <ResultGroup
              id="companies"
              title="Companies"
              href={moreHref("companies", results.companies.length)}
            >
              <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
                {results.companies.map((company) => (
                  <li key={company.securityId}>
                    <CompanyResult company={company} query={query} />
                  </li>
                ))}
              </ul>
            </ResultGroup>
          ) : null}

          {creators.length ? (
            <ResultGroup
              id="creators"
              title="Creators"
              href={moreHref("creators", creators.length)}
            >
              <ul className="divide-y divide-line rounded-xl border border-line bg-surface px-3 sm:px-4">
                {creators.map((creator) => (
                  <li key={creator.id}>
                    <UserListItem user={creator} signedIn={signedIn} />
                  </li>
                ))}
              </ul>
            </ResultGroup>
          ) : null}

          {results.categories.length ? (
            <ResultGroup id="categories" title="Categories">
              <CategoryList categories={results.categories} query={query} />
            </ResultGroup>
          ) : null}
        </div>
      )}
    </div>
  );
}

function SearchForm({ query, scope }: { query: string; scope: SearchScope }) {
  return (
    <form
      action="/search"
      role="search"
      aria-label="Search Indexator"
      className="flex max-w-2xl gap-2"
    >
      <Input
        key={query}
        type="search"
        name="q"
        size="lg"
        defaultValue={query}
        leading={<Search />}
        placeholder="Search indices, companies, creators or themes"
        aria-label="Search indices, companies, creators or themes"
        autoComplete="off"
        enterKeyHint="search"
        maxLength={200}
        className="min-w-0 flex-1"
      />
      {scope !== "all" ? <input type="hidden" name="scope" value={scope} /> : null}
      <Button type="submit" size="lg">
        Search
      </Button>
    </form>
  );
}

function ResultGroup({
  id,
  title,
  href,
  children,
}: {
  id: string;
  title: string;
  href?: string;
  children: React.ReactNode;
}) {
  return (
    <section aria-labelledby={`search-${id}`} className="flex flex-col gap-3">
      <SectionHeader
        as="h2"
        title={title}
        headingId={`search-${id}`}
        href={href}
        linkLabel={`See all ${title.toLowerCase()}`}
      />
      {children}
    </section>
  );
}

/** A compact index card with the matched part of its name and tagline marked. */
function IndexResult({ index, query }: { index: IndexCardData; query: string }) {
  const { stats } = index;
  return (
    <Card
      interactive
      padding="none"
      data-index-color={index.color}
      className="flex h-full min-w-0 flex-wrap items-center gap-x-3 gap-y-2 px-3 py-3 sm:flex-nowrap"
    >
      <IndexCover icon={index.icon} color={index.color} size="md" />
      <div className="min-w-0 flex-1 basis-[calc(100%-3.5rem)] sm:basis-0">
        <h3 className="truncate text-base font-medium text-ink">
          <CardLink href={indexHref(index)}>
            <Highlight text={index.name} query={query} />
          </CardLink>
        </h3>
        {index.tagline ? (
          <p className="truncate text-sm text-ink-secondary">
            <Highlight text={index.tagline} query={query} />
          </p>
        ) : null}
        <p className="flex min-w-0 items-center gap-1.5 text-xs text-ink-tertiary">
          <span className="truncate">
            {index.creator.displayName} · {categoryName(index.category)} ·{" "}
            {pluralize(index.constituentsCount, "company", "companies")}
          </span>
          {index.status === "draft" ? (
            <span className="shrink-0 font-medium text-warning">Draft</span>
          ) : index.visibility === "private" ? (
            <span className="shrink-0 font-medium">Private</span>
          ) : null}
        </p>
      </div>
      <div className="flex w-full items-center justify-between gap-2 pl-14 sm:w-auto sm:shrink-0 sm:flex-col sm:items-end sm:gap-1 sm:pl-0">
        {stats ? (
          <>
            <span className="flex items-baseline gap-1.5">
              <Delta value={stats.periodReturn} suffix={stats.period} size="sm" />
              {index.currency !== HOME_CURRENCY ? (
                <span className="text-2xs text-ink-tertiary">{index.currency}</span>
              ) : null}
            </span>
            <IndexDataBadges index={index} className="relative z-10" />
          </>
        ) : (
          <span className="text-xs text-ink-tertiary">No track record yet</span>
        )}
      </div>
    </Card>
  );
}

function CompanyResult({ company, query }: { company: SearchCompany; query: string }) {
  const href = `/stocks/${encodeURIComponent(company.symbol)}`;
  return (
    <div className="flex flex-col gap-2 px-3 py-3 sm:flex-row sm:items-center sm:gap-4 sm:px-4">
      <Link
        href={href}
        className="group flex min-h-11 min-w-0 flex-1 items-center gap-3 rounded-lg focus-ring"
      >
        <span className="inline-flex h-9 min-w-16 shrink-0 items-center justify-center rounded-md border border-line bg-sunken px-1.5 font-mono text-xs font-medium text-ink">
          <Highlight text={company.ticker} query={query} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium text-ink group-hover:underline">
            <Highlight text={company.name} query={query} />
          </span>
          <span className="block truncate text-xs text-ink-tertiary">
            {company.matchedAlias ? `Also known as ${company.matchedAlias} · ` : ""}
            {company.exchange.code} · {countryName(company.country)} · {company.sector}
            {company.indexCount
              ? ` · in ${pluralize(company.indexCount, "public index", "public indices")}`
              : ""}
          </span>
        </span>
      </Link>
      <Button
        asChild
        variant="ghost"
        size="sm"
        leadingIcon={<Plus aria-hidden />}
        className="self-start sm:self-center"
      >
        <Link
          href={createWithCompanyHref(company.symbol)}
          aria-label={`Start an index with ${company.name}`}
        >
          Start an index with this company
        </Link>
      </Button>
    </div>
  );
}

function CategoryList({
  categories,
  query = "",
}: {
  categories: SearchCategory[];
  query?: string;
}) {
  return (
    <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
      {categories.map((category) => (
        <li key={category.slug} className="min-w-0">
          <Link
            href={`/explore/${category.slug}`}
            className="flex min-h-14 items-center gap-3 rounded-xl border border-line bg-surface px-3 py-2.5 focus-ring transition-colors duration-fast hover:border-line-strong"
          >
            {isCategorySlug(category.slug) ? (
              <CategoryIcon slug={category.slug} icon={category.icon} size="sm" />
            ) : null}
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium text-ink">
                <Highlight text={category.name} query={query} />
              </span>
              <span className="block text-xs text-ink-tertiary tabular-nums">
                {pluralize(category.indexCount, "public index", "public indices")}
              </span>
            </span>
            <ArrowRight aria-hidden className="size-4 shrink-0 text-ink-tertiary" />
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** Before anything is typed: trending indices, popular categories and popular companies. */
function Suggestions({
  suggestions,
  cards,
}: {
  suggestions: SearchResults;
  cards: IndexCardData[];
}) {
  return (
    <div className="flex flex-col gap-10">
      {cards.length ? (
        <ResultGroup id="trending" title="Trending indices">
          <ul className="grid gap-2 lg:grid-cols-2">
            {cards.map((card) => (
              <li key={card.id} className="min-w-0">
                <IndexResult index={card} query="" />
              </li>
            ))}
          </ul>
          <AsOfNote items={cards} className="mt-3" />
          <Disclaimer preset="standing" className="mt-1" />
        </ResultGroup>
      ) : null}
      {suggestions.categories.length ? (
        <ResultGroup id="popular-categories" title="Popular categories">
          <CategoryList categories={suggestions.categories} />
        </ResultGroup>
      ) : null}
      {suggestions.companies.length ? (
        <ResultGroup id="popular-companies" title="Popular companies">
          <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
            {suggestions.companies.map((company) => (
              <li key={company.securityId}>
                <CompanyResult company={company} query="" />
              </li>
            ))}
          </ul>
        </ResultGroup>
      ) : null}
      {!cards.length && !suggestions.categories.length && !suggestions.companies.length ? (
        <EmptyState
          framed
          icon={<Search aria-hidden />}
          title="Search Indexator"
          body="Look for an index, a company by name or ticker, a creator, or a theme."
          action={
            <Button asChild variant="outline">
              <Link href="/explore">Explore indices</Link>
            </Button>
          }
        />
      ) : null}
    </div>
  );
}

async function NoResults({
  query,
  scope,
  viewer,
}: {
  query: string;
  scope: SearchScope;
  viewer: Viewer;
}) {
  const { categories } = await getSearchSuggestions(viewer, { scope: "categories", limit: 6 });
  return (
    <div className="flex flex-col gap-8">
      <EmptyState
        framed
        icon={<SearchX aria-hidden />}
        title={`Nothing found for “${query}”`}
        body="Check the spelling, try a company name or a ticker such as NVDA, or a broader theme like energy."
        action={
          <div className="flex flex-wrap justify-center gap-2">
            {scope !== "all" ? (
              <Button asChild>
                <Link href={searchPageHref(query)}>Search everything</Link>
              </Button>
            ) : null}
            <Button asChild variant={scope !== "all" ? "outline" : "primary"}>
              <Link href="/explore/all">Browse all indices</Link>
            </Button>
            <Button asChild variant="outline" leadingIcon={<Plus aria-hidden />}>
              <Link href={viewer ? "/create" : authHref("/sign-up", "/create")}>
                Create an index
              </Link>
            </Button>
          </div>
        }
      />
      {categories.length ? (
        <section aria-labelledby="search-try-categories" className="flex flex-col gap-3">
          <SectionHeader as="h2" title="Or browse a category" headingId="search-try-categories" />
          <CategoryList categories={categories} />
        </section>
      ) : null}
    </div>
  );
}

export function SearchViewSkeleton() {
  return (
    <div aria-hidden className="flex flex-col gap-6">
      <div className="flex max-w-2xl gap-2">
        <Skeleton className="h-12 flex-1 rounded-lg" />
        <Skeleton className="h-12 w-24 rounded-lg" />
      </div>
      <div className="flex gap-6">
        {TABS.map((tab) => (
          <Skeleton key={tab.scope} className="h-6 w-16" />
        ))}
      </div>
      <Skeleton className="h-4 w-48" />
      <div className="flex flex-col gap-3">
        <Skeleton className="h-6 w-24" />
        <div className="grid gap-2 lg:grid-cols-2">
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="h-20 rounded-xl" />
          ))}
        </div>
      </div>
      <div className="flex flex-col gap-3">
        <Skeleton className="h-6 w-28" />
        <Skeleton className="h-48 rounded-xl" />
      </div>
    </div>
  );
}
