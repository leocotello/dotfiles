"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { Plus, Search, X } from "lucide-react";

import { chartLineColorVar, type ChartColor } from "@/components/charts";
import { IndexCover } from "@/components/index";
import {
  Badge,
  Button,
  IconButton,
  Input,
  ResponsiveDialog,
  ResponsiveDialogBody,
  ResponsiveDialogContent,
  ResponsiveDialogDescription,
  ResponsiveDialogHeader,
  ResponsiveDialogTitle,
  ResponsiveDialogTrigger,
  Spinner,
} from "@/components/ui";
import type { PeriodKey, ReturnType } from "@/lib/engine/types";
import type { IndexCardData } from "@/lib/indices/types";
import type { SearchResults } from "@/lib/search/types";

import { MAX_COMPARE, compareHref } from "./params";

export interface PickerIndex {
  slug: string;
  name: string;
  icon: IndexCardData["icon"];
  color: IndexCardData["color"];
  creator: string;
  /** Private or draft (shown only to its owner). */
  restricted?: boolean;
}

type Loaded = { query: string; items: PickerIndex[] } | { query: string; error: true };

function useIndexSearch(query: string): { items: PickerIndex[] | null; error: boolean } {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const trimmed = query.trim();

  useEffect(() => {
    if (!trimmed) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      fetch(`/api/search?q=${encodeURIComponent(trimmed)}&scope=indices&limit=10`, {
        signal: controller.signal,
      })
        .then((response) => {
          if (!response.ok) throw new Error(String(response.status));
          return response.json() as Promise<SearchResults>;
        })
        .then((results) =>
          setLoaded({
            query: trimmed,
            items: results.indices.map((index) => ({
              slug: index.slug,
              name: index.name,
              icon: index.icon,
              color: index.color,
              creator: index.creator.displayName,
              restricted: index.visibility !== "public" || index.status !== "published",
            })),
          }),
        )
        .catch((error: unknown) => {
          if (!controller.signal.aborted) setLoaded({ query: trimmed, error: true });
          return error;
        });
    }, 150);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [trimmed]);

  if (!trimmed || !loaded || loaded.query !== trimmed) return { items: null, error: false };
  return "error" in loaded ? { items: null, error: true } : { items: loaded.items, error: false };
}

/**
 * The indices being compared, as chips with their chart colour and a remove button, plus an
 * "Add index" dialog that searches every index the viewer can see and offers suggestions.
 */
export function ComparePicker({
  current,
  suggestions,
  period,
  returnType,
}: {
  current: (PickerIndex & { chartColor: ChartColor })[];
  suggestions: PickerIndex[];
  period: PeriodKey;
  returnType: ReturnType;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const search = useIndexSearch(query);
  const slugs = current.map((item) => item.slug);
  const full = current.length >= MAX_COMPARE;

  function go(next: string[]) {
    startTransition(() => router.push(compareHref(next, { period, returnType }), { scroll: false }));
  }

  const trimmed = query.trim();
  const results = (trimmed ? (search.items ?? []) : suggestions).filter(
    (item) => !slugs.includes(item.slug),
  );
  const searching = trimmed.length > 0 && search.items === null && !search.error;

  return (
    <div
      role="group"
      aria-label="Indices being compared"
      className="flex flex-wrap items-center gap-2"
      aria-busy={pending}
    >
      {current.map((item) => (
        <span
          key={item.slug}
          className="border-line bg-surface flex h-11 max-w-full min-w-0 items-center gap-2 rounded-full border pr-1 pl-2"
        >
          <span
            aria-hidden
            className="size-2.5 shrink-0 rounded-full"
            style={{ background: chartLineColorVar(item.chartColor) }}
          />
          <IndexCover icon={item.icon} color={item.color} size="sm" className="size-7" />
          <Link
            href={`/i/${item.slug}`}
            className="text-ink focus-ring min-w-0 truncate rounded-sm text-sm font-medium"
          >
            {item.name}
          </Link>
          <IconButton
            variant="ghost"
            size="sm"
            aria-label={`Remove “${item.name}” from the comparison`}
            onClick={() => go(slugs.filter((slug) => slug !== item.slug))}
          >
            <X aria-hidden />
          </IconButton>
        </span>
      ))}

      {full ? (
        <span className="text-ink-tertiary text-sm">Up to {MAX_COMPARE} indices at a time.</span>
      ) : (
        <ResponsiveDialog
          open={open}
          onOpenChange={(next) => {
            setOpen(next);
            if (next) setQuery("");
          }}
        >
          <ResponsiveDialogTrigger asChild>
            <Button variant="outline" leadingIcon={<Plus aria-hidden />} loading={pending}>
              Add index
            </Button>
          </ResponsiveDialogTrigger>
          <ResponsiveDialogContent size="md">
            <ResponsiveDialogHeader>
              <ResponsiveDialogTitle>Add an index</ResponsiveDialogTitle>
              <ResponsiveDialogDescription>
                Search by name, theme or creator. You can compare up to {MAX_COMPARE}.
              </ResponsiveDialogDescription>
            </ResponsiveDialogHeader>
            <ResponsiveDialogBody className="flex min-h-0 flex-col gap-4">
              <Input
                type="search"
                aria-label="Search indices"
                placeholder="Search indices"
                autoFocus
                leading={<Search aria-hidden />}
                trailing={searching ? <Spinner size="sm" label="Searching" /> : undefined}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
              <p className="eyebrow text-ink-tertiary" aria-live="polite">
                {trimmed
                  ? searching
                    ? "Searching…"
                    : search.error
                      ? "Search is not available right now. Try again in a moment."
                      : `${results.length} ${results.length === 1 ? "result" : "results"}`
                  : "Suggestions"}
              </p>
              {results.length > 0 ? (
                <ul className="divide-line -mx-1 flex max-h-[50dvh] flex-col divide-y overflow-y-auto px-1">
                  {results.map((item) => (
                    <li key={item.slug} className="flex items-center gap-3 py-2.5">
                      <IndexCover icon={item.icon} color={item.color} size="sm" />
                      <div className="flex min-w-0 flex-1 flex-col">
                        <span className="text-ink truncate text-sm font-medium">{item.name}</span>
                        <span className="flex items-center gap-1.5">
                          <span className="text-ink-tertiary truncate text-xs">
                            {item.creator}
                          </span>
                          {item.restricted ? (
                            <Badge size="sm" variant="outline">
                              Only you
                            </Badge>
                          ) : null}
                        </span>
                      </div>
                      <Button
                        variant="outline"
                        size="sm"
                        aria-label={`Add “${item.name}”`}
                        onClick={() => {
                          setOpen(false);
                          go([...slugs, item.slug]);
                        }}
                      >
                        Add
                      </Button>
                    </li>
                  ))}
                </ul>
              ) : !searching && !search.error ? (
                <p className="text-ink-secondary py-4 text-center text-sm">
                  {trimmed ? `No index matches “${trimmed}”.` : "Type to search every index you can see."}
                </p>
              ) : null}
            </ResponsiveDialogBody>
          </ResponsiveDialogContent>
        </ResponsiveDialog>
      )}
    </div>
  );
}
