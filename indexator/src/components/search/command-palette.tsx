"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { Command } from "cmdk";
import { Dialog as DialogPrimitive } from "radix-ui";
import {
  ArrowRight,
  Clock,
  Compass,
  FolderOpen,
  Plus,
  Search,
  TriangleAlert,
  X,
} from "lucide-react";

import { IndexCover } from "@/components/index";
import { Avatar, Kbd, Spinner } from "@/components/ui";
import { scrim } from "@/components/ui/styles";
import { categoryName, isCategorySlug } from "@/lib/domain/categories";
import { countryName } from "@/lib/domain/countries";
import type { SearchResults } from "@/lib/search/types";
import { cn } from "@/lib/utils/cn";
import { pluralize } from "@/lib/utils/format";

import { CategoryIcon } from "../explore/category-tiles";
import { Highlight } from "./highlight";
import { markReturningFocus, OPEN_PALETTE_EVENT, type OpenPaletteDetail } from "./palette-events";
import { addRecentSearch, readRecentSearches, writeRecentSearches } from "./recent-searches";

const DEBOUNCE_MS = 150;
const RESULT_LIMIT = 5;

type Status = "idle" | "loading" | "ready" | "error";

const QUICK_ACTIONS = [
  { href: "/create", label: "Create an index", icon: Plus },
  { href: "/explore", label: "Explore indices", icon: Compass },
  { href: "/library", label: "My indices", icon: FolderOpen },
] as const;

const noopSubscribe = () => () => {};

/** Apple keyboards have ⌘; everything else uses Ctrl. The server render assumes ⌘. */
function useIsApplePlatform() {
  return useSyncExternalStore(
    noopSubscribe,
    () => /Mac|iPhone|iPad|iPod/i.test(navigator.userAgent),
    () => true,
  );
}

export function searchHref(query: string): string {
  const q = query.trim();
  return q ? `/search?q=${encodeURIComponent(q)}` : "/search";
}

/** Is this click on the shell's mobile search link (a plain left click, no modifier)? */
function isSearchLinkClick(event: MouseEvent): boolean {
  if (event.defaultPrevented || event.button !== 0) return false;
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return false;
  const target = event.target instanceof Element ? event.target : null;
  return Boolean(target?.closest('header a[href="/search"]'));
}

// Tertiary meta text is too faint on the selected row's fill (< 4.5:1); it steps up to secondary there.
const itemClass =
  "flex min-h-12 cursor-pointer items-center gap-3 rounded-lg px-3 py-2 text-base text-ink outline-none select-none data-[selected=true]:bg-fill-hover data-[selected=true]:[&_.text-ink-tertiary]:text-ink-secondary data-[disabled=true]:cursor-default data-[disabled=true]:opacity-60";

const groupClass =
  "px-2 pb-2 [&_[cmdk-group-heading]]:eyebrow [&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:pt-3 [&_[cmdk-group-heading]]:pb-1.5 [&_[cmdk-group-heading]]:text-ink-tertiary";

/**
 * The universal search palette (mounted once, in the app shell's search slot).
 *
 * - Opens with ⌘K / Ctrl+K anywhere, from the desktop top-bar field it renders, from the shell's
 *   search icon on phones (the link to /search still works without JavaScript), and from
 *   `openCommandPalette()`.
 * - Debounced autocomplete against `GET /api/search` (stale requests are aborted); grouped results
 *   with arrow-key navigation; Enter opens the selection; "See all results" goes to /search.
 * - Before typing: recent searches (this browser only, clearable), quick actions, suggestions.
 * - A centred dialog from `sm`, a full-screen sheet on phones. Escape closes and returns focus.
 */
export function CommandPalette() {
  const router = useRouter();
  const isApple = useIsApplePlatform();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResults | null>(null);
  const [status, setStatus] = useState<Status>("idle");
  const [recent, setRecent] = useState<string[]>([]);
  const requestId = useRef(0);
  const opener = useRef<HTMLElement | null>(null);

  const show = useCallback((initial = "") => {
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setRecent(readRecentSearches());
    setQuery(initial);
    setOpen(true);
  }, []);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key.toLowerCase() !== "k" || !(event.metaKey || event.ctrlKey) || event.altKey) {
        return;
      }
      event.preventDefault();
      if (open) setOpen(false);
      else show();
    }
    function onOpenEvent(event: Event) {
      show((event as CustomEvent<OpenPaletteDetail>).detail?.query ?? "");
    }
    function onClick(event: MouseEvent) {
      if (!isSearchLinkClick(event)) return;
      event.preventDefault();
      event.stopPropagation();
      show();
    }
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener(OPEN_PALETTE_EVENT, onOpenEvent);
    document.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener(OPEN_PALETTE_EVENT, onOpenEvent);
      document.removeEventListener("click", onClick, true);
    };
  }, [open, show]);

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    const id = ++requestId.current;
    const timer = setTimeout(async () => {
      setStatus("loading");
      try {
        const params = new URLSearchParams({ q: query.trim(), limit: String(RESULT_LIMIT) });
        const response = await fetch(`/api/search?${params}`, {
          signal: controller.signal,
          headers: { accept: "application/json" },
        });
        if (!response.ok) throw new Error(`Search answered ${response.status}`);
        const data = (await response.json()) as SearchResults;
        if (id !== requestId.current) return;
        setResults(data);
        setStatus("ready");
      } catch (error) {
        if (controller.signal.aborted || id !== requestId.current) return;
        console.warn("Search request failed", error);
        setStatus("error");
      }
    }, DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [open, query]);

  function remember(text: string) {
    if (!text.trim()) return;
    const next = addRecentSearch(readRecentSearches(), text);
    writeRecentSearches(next);
    setRecent(next);
  }

  function go(href: string, rememberQuery = true) {
    if (rememberQuery) remember(query);
    setOpen(false);
    router.push(href);
  }

  function clearRecent() {
    writeRecentSearches([]);
    setRecent([]);
  }

  const typed = query.trim();
  const display = results;
  // Results of an earlier query stay on screen, dimmed, until the new ones arrive.
  const current =
    results !== null &&
    (results.isSuggestions ? !typed : results.query === typed.replace(/\s+/g, " "));
  const stale = results !== null && !current;
  const matchQuery = display && !display.isSuggestions ? display.query : "";
  const total = display
    ? display.indices.length +
      display.companies.length +
      display.creators.length +
      display.categories.length
    : 0;
  const noMatches = Boolean(typed) && status === "ready" && current && total === 0;

  const announcement =
    status === "loading"
      ? "Searching…"
      : status === "error"
        ? "Search is not responding."
        : typed && current
          ? total === 0
            ? `No matches for ${typed}.`
            : `${pluralize(total, "result")} for ${typed}.`
          : "";

  return (
    <>
      <button
        type="button"
        onClick={() => show()}
        aria-keyshortcuts="Meta+K Control+K"
        aria-haspopup="dialog"
        data-slot="search-trigger"
        className="group flex h-10 w-full max-w-md items-center gap-2.5 rounded-lg border border-line bg-surface px-3 text-left text-base text-ink-tertiary shadow-xs focus-ring transition-colors duration-fast hover:border-line-strong"
      >
        <Search aria-hidden className="size-[1.125rem] shrink-0" />
        <span className="flex-1 truncate">Search indices, companies and people</span>
        <span aria-hidden className="flex items-center gap-1">
          <Kbd>{isApple ? "⌘" : "Ctrl"}</Kbd>
          <Kbd>K</Kbd>
        </span>
      </button>

      <DialogPrimitive.Root open={open} onOpenChange={setOpen}>
        <DialogPrimitive.Portal>
          <DialogPrimitive.Overlay className={cn(scrim, "max-sm:hidden")} />
          <DialogPrimitive.Content
            aria-describedby={undefined}
            data-slot="command-palette"
            onCloseAutoFocus={(event) => {
              // Hand focus back to whatever opened the palette (Radix loses it when the palette
              // was opened by an event rather than by a Dialog.Trigger).
              const target = opener.current;
              opener.current = null;
              if (!target?.isConnected || target === document.body) return;
              event.preventDefault();
              markReturningFocus();
              target.focus({ preventScroll: true });
            }}
            className={cn(
              "fixed inset-0 z-modal flex flex-col bg-raised text-ink outline-none",
              "animate-fade-in pt-safe sm:pt-0",
              "sm:inset-x-4 sm:top-[10vh] sm:bottom-auto sm:mx-auto sm:max-h-[min(36rem,80vh)] sm:w-auto sm:max-w-xl sm:rounded-2xl sm:border sm:border-line sm:shadow-lg",
              "data-[state=closed]:animate-fade-out sm:animate-pop-in",
            )}
          >
            <DialogPrimitive.Title className="sr-only">Search Indexator</DialogPrimitive.Title>
            <Command
              shouldFilter={false}
              loop
              label="Search indices, companies, creators and categories"
              className="flex min-h-0 flex-1 flex-col"
            >
              <div className="flex h-14 shrink-0 items-center gap-2 border-b border-line px-4">
                <Search aria-hidden className="size-5 shrink-0 text-ink-tertiary" />
                <Command.Input
                  value={query}
                  onValueChange={setQuery}
                  placeholder="Search indices, companies and people"
                  aria-label="Search"
                  maxLength={200}
                  className="h-full min-w-0 flex-1 bg-transparent text-base text-ink outline-none placeholder:text-ink-tertiary pointer-coarse:text-[1rem]"
                />
                {status === "loading" ? <Spinner size="sm" label="Searching" /> : null}
                {query ? (
                  <button
                    type="button"
                    onClick={() => setQuery("")}
                    aria-label="Clear search"
                    className="hit-area inline-flex size-8 items-center justify-center rounded-full text-ink-tertiary focus-ring hover:text-ink"
                  >
                    <X aria-hidden className="size-4" />
                  </button>
                ) : null}
                <DialogPrimitive.Close className="inline-flex min-h-11 items-center rounded-md px-2 text-base font-medium text-accent-ink focus-ring sm:hidden">
                  Cancel
                </DialogPrimitive.Close>
              </div>

              <p aria-live="polite" className="sr-only">
                {announcement}
              </p>

              <Command.List
                className={cn(
                  "min-h-0 flex-1 overflow-y-auto overscroll-contain py-1 transition-opacity sm:max-h-[28rem]",
                  stale && "opacity-60",
                )}
              >
                {status === "error" ? (
                  <div className="flex items-start gap-2 px-5 pt-4 pb-2 text-sm text-ink-secondary">
                    <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-warning" />
                    <span>
                      Search is not responding right now. You can still open the full results page.
                    </span>
                  </div>
                ) : null}
                {noMatches ? (
                  <div className="px-5 pt-4 pb-2 text-sm">
                    <p className="font-medium text-ink">No matches for “{typed}”</p>
                    <p className="mt-1 text-ink-secondary">
                      Try a company name, a ticker such as NVDA, or a theme like energy.
                    </p>
                  </div>
                ) : null}

                {!typed && recent.length ? (
                  <Command.Group heading="Recent searches" className={groupClass}>
                    {recent.map((entry) => (
                      <Command.Item
                        key={entry}
                        value={`recent:${entry}`}
                        onSelect={() => setQuery(entry)}
                        className={itemClass}
                      >
                        <Clock aria-hidden className="size-4 shrink-0 text-ink-tertiary" />
                        <span className="min-w-0 flex-1 truncate">{entry}</span>
                      </Command.Item>
                    ))}
                    <Command.Item
                      value="recent:clear"
                      onSelect={clearRecent}
                      className={cn(itemClass, "min-h-11 text-sm text-ink-secondary")}
                    >
                      <X aria-hidden className="size-4 shrink-0" />
                      Clear recent searches
                    </Command.Item>
                  </Command.Group>
                ) : null}

                {display?.indices.length ? (
                  <Command.Group
                    heading={display.isSuggestions ? "Trending indices" : "Indices"}
                    className={groupClass}
                  >
                    {display.indices.map((index) => (
                      <Command.Item
                        key={index.id}
                        value={`index:${index.slug}`}
                        onSelect={() =>
                          go(
                            index.status === "draft"
                              ? `/create?draft=${encodeURIComponent(index.id)}`
                              : `/i/${index.slug}`,
                          )
                        }
                        className={itemClass}
                      >
                        <IndexCover icon={index.icon} color={index.color} size="sm" />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-medium">
                            <Highlight text={index.name} query={matchQuery} />
                          </span>
                          <span className="block truncate text-xs text-ink-tertiary">
                            {index.creator.displayName} ·{" "}
                            {isCategorySlug(index.category)
                              ? categoryName(index.category)
                              : index.category}
                          </span>
                        </span>
                        {index.status === "draft" ? (
                          <span className="text-xs font-medium text-warning">Draft</span>
                        ) : index.visibility === "private" ? (
                          <span className="text-xs font-medium text-ink-tertiary">Private</span>
                        ) : null}
                      </Command.Item>
                    ))}
                  </Command.Group>
                ) : null}

                {display?.companies.length ? (
                  <Command.Group
                    heading={display.isSuggestions ? "Popular companies" : "Companies"}
                    className={groupClass}
                  >
                    {display.companies.map((company) => (
                      <Command.Item
                        key={company.securityId}
                        value={`company:${company.symbol}`}
                        onSelect={() => go(`/stocks/${encodeURIComponent(company.symbol)}`)}
                        className={itemClass}
                      >
                        <span className="inline-flex h-8 min-w-14 shrink-0 items-center justify-center rounded-md border border-line bg-sunken px-1.5 font-mono text-xs font-medium text-ink">
                          <Highlight text={company.ticker} query={matchQuery} />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-medium">
                            <Highlight text={company.name} query={matchQuery} />
                          </span>
                          <span className="block truncate text-xs text-ink-tertiary">
                            {company.matchedAlias ? `Also known as ${company.matchedAlias} · ` : ""}
                            {company.exchange.code} · {countryName(company.country)} ·{" "}
                            {company.sector}
                          </span>
                        </span>
                      </Command.Item>
                    ))}
                  </Command.Group>
                ) : null}

                {display?.creators.length ? (
                  <Command.Group heading="Creators" className={groupClass}>
                    {display.creators.map((creator) => (
                      <Command.Item
                        key={creator.id}
                        value={`creator:${creator.username}`}
                        onSelect={() => go(`/u/${creator.username}`)}
                        className={itemClass}
                      >
                        <Avatar
                          name={creator.displayName}
                          src={creator.avatarUrl}
                          color={creator.avatarColor}
                          size="sm"
                          decorative
                        />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-medium">
                            <Highlight text={creator.displayName} query={matchQuery} />
                          </span>
                          <span className="block truncate text-xs text-ink-tertiary">
                            @<Highlight text={creator.username} query={matchQuery} />
                          </span>
                        </span>
                      </Command.Item>
                    ))}
                  </Command.Group>
                ) : null}

                {display?.categories.length && !display.isSuggestions ? (
                  <Command.Group heading="Categories" className={groupClass}>
                    {display.categories.map((category) => (
                      <Command.Item
                        key={category.slug}
                        value={`category:${category.slug}`}
                        onSelect={() => go(`/explore/${category.slug}`)}
                        className={itemClass}
                      >
                        {isCategorySlug(category.slug) ? (
                          <CategoryIcon slug={category.slug} icon={category.icon} size="sm" />
                        ) : null}
                        <span className="min-w-0 flex-1 truncate font-medium">
                          <Highlight text={category.name} query={matchQuery} />
                        </span>
                        <span className="text-xs text-ink-tertiary tabular-nums">
                          {pluralize(category.indexCount, "index", "indices")}
                        </span>
                      </Command.Item>
                    ))}
                  </Command.Group>
                ) : null}

                {typed ? (
                  <Command.Group className={groupClass}>
                    <Command.Item
                      value="search:all"
                      onSelect={() => go(searchHref(typed))}
                      className={itemClass}
                    >
                      <Search aria-hidden className="size-4 shrink-0 text-ink-tertiary" />
                      <span className="min-w-0 flex-1 truncate">See all results for “{typed}”</span>
                      <ArrowRight aria-hidden className="size-4 shrink-0 text-ink-tertiary" />
                    </Command.Item>
                  </Command.Group>
                ) : (
                  <Command.Group heading="Quick actions" className={groupClass}>
                    {QUICK_ACTIONS.map((action) => (
                      <Command.Item
                        key={action.href}
                        value={`action:${action.href}`}
                        onSelect={() => go(action.href, false)}
                        className={itemClass}
                      >
                        <action.icon aria-hidden className="size-4 shrink-0 text-ink-tertiary" />
                        <span className="min-w-0 flex-1 truncate">{action.label}</span>
                      </Command.Item>
                    ))}
                  </Command.Group>
                )}
              </Command.List>

              <div className="hidden shrink-0 items-center gap-4 border-t border-line px-4 py-2.5 text-xs text-ink-tertiary sm:flex">
                <span className="flex items-center gap-1">
                  <Kbd>↑</Kbd>
                  <Kbd>↓</Kbd> to move
                </span>
                <span className="flex items-center gap-1">
                  <Kbd>↵</Kbd> to open
                </span>
                <span className="flex items-center gap-1">
                  <Kbd>esc</Kbd> to close
                </span>
              </div>
            </Command>
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>
    </>
  );
}
