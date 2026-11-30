"use client";

import { useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Search } from "lucide-react";

import { openCommandPalette, isReturningFocus } from "@/components/search/palette-events";
import { Input, SegmentedControl } from "@/components/ui";
import type { PeriodKey } from "@/lib/engine";
import { cn } from "@/lib/utils/cn";

import { PERIOD_OPTIONS } from "./browse-params";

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
 * The period of the "Top performing" ranking, kept in the URL (`?period=`). While the new
 * ranking streams in, the current one stays on screen, dimmed.
 */
export function PeriodRanking({ value, children }: { value: PeriodKey; children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [pending, startTransition] = useTransition();

  function change(next: PeriodKey) {
    const params = new URLSearchParams(searchParams);
    params.set("period", next);
    startTransition(() => router.replace(`${pathname}?${params}`, { scroll: false }));
  }

  return (
    <div className="flex flex-col gap-3">
      <SegmentedControl
        aria-label="Performance period"
        options={PERIOD_OPTIONS}
        value={value}
        onValueChange={change}
        size="sm"
        className="self-start"
      />
      <div
        aria-busy={pending}
        className={cn("duration-fast transition-opacity", pending && "opacity-60")}
      >
        {children}
      </div>
    </div>
  );
}
