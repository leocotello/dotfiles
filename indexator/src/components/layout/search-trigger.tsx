"use client";

import { useEffect, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";

import { Kbd } from "@/components/ui/kbd";
import { cn } from "@/lib/utils/cn";

const SEARCH_PATH = "/search";

const noopSubscribe = () => () => {};

/** Apple keyboards have ⌘; everything else uses Ctrl. Server render assumes ⌘ and corrects on hydration. */
function useIsApplePlatform() {
  return useSyncExternalStore(
    noopSubscribe,
    () => /Mac|iPhone|iPad|iPod/i.test(navigator.userAgent),
    () => true,
  );
}

/**
 * The search field in the desktop top bar. It looks like an input but is a link to /search, and
 * ⌘K / Ctrl+K goes there from anywhere.
 */
export function SearchTrigger({ className }: { className?: string }) {
  const router = useRouter();
  const isApple = useIsApplePlatform();

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key.toLowerCase() === "k" && (event.metaKey || event.ctrlKey) && !event.altKey) {
        event.preventDefault();
        router.push(SEARCH_PATH);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [router]);

  return (
    <Link
      href={SEARCH_PATH}
      data-slot="search-trigger"
      className={cn(
        "focus-ring group border-line bg-surface text-ink-tertiary duration-fast hover:border-line-strong flex h-10 w-full max-w-md items-center gap-2.5 rounded-lg border px-3 text-base shadow-xs transition-colors",
        className,
      )}
    >
      <Search aria-hidden className="size-[1.125rem] shrink-0" />
      <span className="flex-1 truncate">Search indices, companies and people</span>
      <span aria-hidden className="flex items-center gap-1">
        <Kbd>{isApple ? "⌘" : "Ctrl"}</Kbd>
        <Kbd>K</Kbd>
      </span>
    </Link>
  );
}
