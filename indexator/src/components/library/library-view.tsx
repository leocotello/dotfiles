import Link from "next/link";
import { Plus } from "lucide-react";

import { DemoSignIn } from "@/components/auth/demo-sign-in";
import { IndexCard, IndexCardSkeleton, authHref } from "@/components/index";
import { PageContainer, StatusScreen } from "@/components/layout";
import { Button, EmptyState, PageHeader, Skeleton } from "@/components/ui";
import { getCurrentUser, isDemoLoginEnabled } from "@/lib/auth";
import {
  getFollowedIndices,
  getFollowedIndicesSummary,
  getSavedIndices,
  getUserIndices,
} from "@/lib/indices";
import type { IndexCardData, IndexCardPage } from "@/lib/indices/types";
import { listUserCollections } from "@/lib/social";
import type { CollectionSummary } from "@/lib/social/types";

import { CardActions, type CardActionsKind } from "./card-actions";
import { CollectionCard } from "./collection-card";
import { FollowedSummary } from "./followed-summary";
import { LibraryTabs } from "./library-tabs";
import { NewCollectionDialog } from "./new-collection-dialog";
import {
  LIBRARY_TAB_LABELS,
  LIBRARY_TABS,
  libraryHref,
  parseLibraryParams,
  sortCards,
  sortsFor,
  type LibraryTab,
} from "./params";
import { SortSelect } from "./sort-select";

/** Cards per page of a shelf (the list services' maximum). */
const PAGE_SIZE = 60;

type Params = Record<string, string | string[] | undefined>;
type Shelf = Exclude<LibraryTab, "collections">;

function GuestScreen() {
  const demo = isDemoLoginEnabled();
  return (
    <StatusScreen
      variant="inline"
      eyebrow="My indices"
      title="Your library lives in your account"
      body="Sign in to see the indices you created, follow and saved, your drafts and your collections. Creating an account is free."
      actions={
        <>
          <Button asChild>
            <Link href={authHref("/sign-in", "/library")}>Sign in</Link>
          </Button>
          <Button asChild variant="outline">
            <Link href={authHref("/sign-up", "/library")}>Create account</Link>
          </Button>
          <Button asChild variant="ghost">
            <Link href="/explore">Explore indices</Link>
          </Button>
          {demo ? (
            <div className="mt-4 w-full max-w-sm">
              <DemoSignIn next="/library" />
            </div>
          ) : null}
        </>
      }
    />
  );
}

function loadShelf(tab: Shelf, userId: string, cursor: string | null): Promise<IndexCardPage> {
  const options = { limit: PAGE_SIZE, cursor, period: "1Y" as const };
  const viewer = { id: userId };
  switch (tab) {
    case "created":
      return getUserIndices(userId, viewer, "published", options);
    case "private":
      return getUserIndices(userId, viewer, "private", options);
    case "drafts":
      return getUserIndices(userId, viewer, "drafts", options);
    case "following":
      return getFollowedIndices(userId, options);
    case "saved":
      return getSavedIndices(userId, options);
  }
}

const ACTIONS_BY_TAB: Record<Shelf, CardActionsKind | null> = {
  created: "owned",
  private: "owned",
  drafts: "draft",
  following: "following",
  saved: null,
};

function ShelfGrid({ items, tab }: { items: readonly IndexCardData[]; tab: Shelf }) {
  const kind = ACTIONS_BY_TAB[tab];
  return (
    <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {items.map((index) => (
        <li key={index.id} className="flex min-w-0 flex-col gap-2" data-testid="library-item">
          <IndexCard index={index} signedIn className="flex-1" />
          {kind ? <CardActions kind={kind} index={index} /> : null}
        </li>
      ))}
    </ul>
  );
}

function ShelfEmpty({ tab }: { tab: Shelf }) {
  const create = (
    <Button asChild leadingIcon={<Plus aria-hidden />}>
      <Link href="/create">Create an index</Link>
    </Button>
  );
  const explore = (label: string) => (
    <Button asChild variant={tab === "following" || tab === "saved" ? "primary" : "outline"}>
      <Link href="/explore">{label}</Link>
    </Button>
  );
  const copy: Record<Shelf, { title: string; body: string; action: React.ReactNode }> = {
    created: {
      title: "No public indices yet",
      body: "Indices you publish publicly appear here. Build one around an idea you want to track.",
      action: (
        <>
          {create}
          {explore("Explore for ideas")}
        </>
      ),
    },
    private: {
      title: "No private indices",
      body: "An index published as private is visible only to you. Choose private when you publish, or switch an existing one here.",
      action: create,
    },
    drafts: {
      title: "No drafts",
      body: "The builder saves your work as you go. Unfinished indices wait here until you publish them.",
      action: create,
    },
    following: {
      title: "You are not following any indices",
      body: "Follow an index to keep an eye on it. Followed indices and their combined average appear here.",
      action: explore("Explore indices"),
    },
    saved: {
      title: "Nothing saved yet",
      body: "Save an index to come back to it later, or file it in a collection.",
      action: explore("Explore indices"),
    },
  };
  const { title, body, action } = copy[tab];
  return <EmptyState framed title={title} body={body} action={action} />;
}

function CollectionsGrid({ collections }: { collections: readonly CollectionSummary[] }) {
  if (collections.length === 0) {
    return (
      <EmptyState
        framed
        title="No collections yet"
        body="Group indices around a theme, like “My AI thesis” or “Long-term ideas”. Collections are private unless you make them public."
        action={<NewCollectionDialog />}
      />
    );
  }
  return (
    <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {collections.map((collection) => (
        <li key={collection.id} className="min-w-0" data-testid="collection-card">
          <CollectionCard collection={collection} />
        </li>
      ))}
    </ul>
  );
}

function countLabel(page: IndexCardPage): number | undefined {
  return page.nextCursor ? undefined : page.items.length;
}

/**
 * The signed-in user's library: six tabs with counts, the followed-indices average on the
 * Following tab, per-card owner actions and the collections grid. Guests get a sign-in screen.
 */
export async function LibraryView({ searchParams }: { searchParams: Promise<Params> }) {
  const user = await getCurrentUser();
  if (!user) return <GuestScreen />;

  const params = parseLibraryParams(await searchParams);
  const { tab, sort, cursor } = params;
  const viewer = { id: user.id };

  const shelves = LIBRARY_TABS.filter((name): name is Shelf => name !== "collections");
  const [firstPages, collections, summary] = await Promise.all([
    Promise.all(shelves.map((name) => loadShelf(name, user.id, null))),
    listUserCollections(user.id, viewer),
    tab === "following" ? getFollowedIndicesSummary(user.id) : Promise.resolve(null),
  ]);
  const pages = Object.fromEntries(shelves.map((name, i) => [name, firstPages[i]])) as Record<
    Shelf,
    IndexCardPage
  >;
  const active: IndexCardPage | null =
    tab === "collections" ? null : cursor ? await loadShelf(tab, user.id, cursor) : pages[tab];

  const tabs = LIBRARY_TABS.map((name) => ({
    href: libraryHref(name),
    label: LIBRARY_TAB_LABELS[name],
    count: name === "collections" ? collections.length : countLabel(pages[name]),
  }));

  const sorts = sortsFor(tab);
  const showSort = active !== null && active.items.length > 1 && sorts.length > 0;

  return (
    <PageContainer className="gap-6 lg:gap-8">
      <PageHeader
        title="My indices"
        description="Everything you build, follow and keep, in one place."
        actions={
          tab === "collections" ? (
            <NewCollectionDialog />
          ) : (
            <Button asChild leadingIcon={<Plus aria-hidden />}>
              <Link href="/create">Create index</Link>
            </Button>
          )
        }
      />

      <LibraryTabs tabs={tabs} param="tab" aria-label="Library sections" active={tab} />

      <section aria-labelledby="library-section" className="flex flex-col gap-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="library-section" className="heading-md text-ink">
            {LIBRARY_TAB_LABELS[tab]}
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            {tab === "following" && pages.following.items.length >= 2 ? (
              <Button asChild variant="outline" size="sm">
                <Link
                  href={`/compare?i=${pages.following.items
                    .slice(0, 4)
                    .map((index) => index.slug)
                    .join(",")}`}
                >
                  Compare followed
                </Link>
              </Button>
            ) : null}
            {showSort ? <SortSelect tab={tab} value={sort} options={sorts} /> : null}
          </div>
        </div>

        {summary && summary.count > 0 ? <FollowedSummary summary={summary} /> : null}

        {active === null ? (
          <CollectionsGrid collections={collections} />
        ) : active.items.length === 0 ? (
          <ShelfEmpty tab={tab as Shelf} />
        ) : (
          <ShelfGrid items={sortCards(active.items, sort)} tab={tab as Shelf} />
        )}

        {active && (cursor || active.nextCursor) ? (
          <nav aria-label="More pages" className="flex flex-wrap items-center gap-2">
            {cursor ? (
              <Button asChild variant="ghost">
                <Link href={libraryHref(tab, { sort })}>Back to the first page</Link>
              </Button>
            ) : null}
            {active.nextCursor ? (
              <Button asChild variant="outline">
                <Link href={libraryHref(tab, { sort, cursor: active.nextCursor })}>Next page</Link>
              </Button>
            ) : null}
          </nav>
        ) : null}
      </section>
    </PageContainer>
  );
}

export function LibraryViewSkeleton() {
  return (
    <PageContainer className="gap-6 lg:gap-8" aria-busy>
      <div className="flex flex-col gap-3">
        <Skeleton className="h-10 w-48" />
        <Skeleton className="h-5 w-72 max-w-full" />
      </div>
      <Skeleton className="h-11 w-full" />
      <div className="flex flex-col gap-5">
        <Skeleton className="h-7 w-32" />
        <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 6 }, (_, i) => (
            <li key={i}>
              <IndexCardSkeleton />
            </li>
          ))}
        </ul>
      </div>
    </PageContainer>
  );
}
