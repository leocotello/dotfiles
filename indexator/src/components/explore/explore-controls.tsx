"use client";

import { Search } from "lucide-react";

import { openCommandPalette, isReturningFocus } from "@/components/search/palette-events";
import { Input, LinkTabs } from "@/components/ui";
import type { PeriodKey } from "@/lib/engine";

import { DEFAULT_RANKING_PERIOD, PERIOD_OPTIONS } from "./browse-params";

/**
 * The prominent search field of /explore. It is a real GET form to /search (works without
 * JavaScript); with JavaScript, focusing or clicking it opens the command palette with whatever
 * was typed, so autocomplete is one keystroke away.
 */
export function ExploreSearchField({ className }: { className?: string }) {
  function open(value: string) {
    openCommandPalette({ query: value });
  }
  return (
    <form action="/search" role="search" aria-label="Search Indexator" className={className}>
      <Input
        type="search"
        name="q"
        size="lg"
        leading={<Search />}
        placeholder="Search indices, companies, creators or themes"
        aria-label="Search indices, companies, creators or themes"
        autoComplete="off"
        enterKeyHint="search"
        maxLength={200}
        onFocus={(event) => {
          if (!isReturningFocus()) open(event.currentTarget.value);
        }}
        onClick={(event) => open(event.currentTarget.value)}
        inputClassName="rounded-xl shadow-xs"
      />
    </form>
  );
}

/**
 * The period of the "Top performing" ranking, kept in the URL (`?period=`, none for the default
 * 1Y). Segments are links, so the control works without JavaScript and Back restores a period;
 * while the new ranking streams in, the current one stays on screen.
 */
export function PeriodRanking({ value, children }: { value: PeriodKey; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-3">
      <div className="max-w-full overflow-x-auto">
        <LinkTabs
          aria-label="Performance period"
          variant="segmented"
          size="sm"
          param="period"
          tabs={PERIOD_OPTIONS.map((option) => ({
            href: option.value === DEFAULT_RANKING_PERIOD ? "/explore" : `/explore?period=${option.value}`,
            label: (
              <>
                <span aria-hidden>{option.label}</span>
                <span className="sr-only">{option.ariaLabel}</span>
              </>
            ),
          }))}
        />
      </div>
      <div data-period={value}>{children}</div>
    </div>
  );
}
