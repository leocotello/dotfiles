import { createElement } from "react";
import Link from "next/link";

import { Skeleton } from "@/components/ui";
import { CATEGORIES, type CategorySlug } from "@/lib/domain/categories";
import type { IndexColor } from "@/lib/domain/colors";
import { getIndexIcon } from "@/lib/domain/icon-registry";
import { cn } from "@/lib/utils/cn";
import { pluralize } from "@/lib/utils/format";

/** Each category's colour, from the index palette (tiles, category headers). */
export const CATEGORY_COLORS: Record<CategorySlug, IndexColor> = {
  technology: "cobalt",
  "artificial-intelligence": "violet",
  energy: "amber",
  healthcare: "rose",
  finance: "emerald",
  "consumer-goods": "orange",
  industrial: "slate",
  defense: "sand",
  "emerging-markets": "teal",
  sustainability: "lime",
  "leadership-founders": "plum",
  geography: "sky",
  "alternative-themes": "violet",
};

export function categoryHref(slug: string): string {
  return `/explore/${slug}`;
}

/** The category's icon on its colour, like an index cover. */
export function CategoryIcon({
  slug,
  icon,
  size = "md",
  className,
}: {
  slug: CategorySlug;
  icon: string;
  size?: "sm" | "md" | "lg";
  className?: string;
}) {
  return (
    <span
      aria-hidden
      data-index-color={CATEGORY_COLORS[slug]}
      className={cn(
        "bg-ix-subtle text-ix-ink inline-flex shrink-0 items-center justify-center",
        size === "sm" && "size-8 rounded-md [&_svg]:size-4",
        size === "md" && "size-10 rounded-lg [&_svg]:size-5",
        size === "lg" && "size-14 rounded-xl [&_svg]:size-7",
        className,
      )}
    >
      {createElement(getIndexIcon(icon))}
    </span>
  );
}

/** The 13 categories as tiles with their public index counts (`counts` by slug). */
export function CategoryTiles({
  counts,
  className,
}: {
  counts: ReadonlyMap<string, number>;
  className?: string;
}) {
  return (
    <ul className={cn("grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4", className)}>
      {CATEGORIES.map((category) => {
        const count = counts.get(category.slug) ?? 0;
        return (
          <li key={category.slug} className="min-w-0">
            <Link
              href={categoryHref(category.slug)}
              data-index-color={CATEGORY_COLORS[category.slug]}
              className="focus-ring group border-line bg-surface duration-fast hover:border-line-strong hover:bg-ix-subtle flex h-full min-h-11 flex-col gap-3 rounded-xl border p-3 transition-colors sm:p-4"
            >
              <CategoryIcon slug={category.slug} icon={category.icon} />
              <span className="flex min-w-0 flex-col gap-0.5">
                <span className="text-ink text-base leading-snug font-medium text-balance">
                  {category.name}
                </span>
                <span className="text-ink-tertiary text-xs tabular-nums">
                  {pluralize(count, "index", "indices")}
                </span>
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

export function CategoryTilesSkeleton({ className }: { className?: string }) {
  return (
    <div
      role="status"
      className={cn("grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4", className)}
    >
      <span className="sr-only">Loading categories</span>
      {CATEGORIES.map((category) => (
        <div
          key={category.slug}
          aria-hidden
          className="border-line bg-surface flex flex-col gap-3 rounded-xl border p-3 sm:p-4"
        >
          <Skeleton className="size-10 rounded-lg" />
          <Skeleton className="h-4 w-3/4" />
          <Skeleton className="h-3 w-1/3" />
        </div>
      ))}
    </div>
  );
}
