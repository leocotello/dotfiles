import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";

import { cn } from "@/lib/utils/cn";

import { Button, buttonVariants, type ButtonProps } from "./button";

/** Page numbers to show around `page`: first, last, neighbours, with `null` for a gap. */
function pageWindow(page: number, pageCount: number): (number | null)[] {
  const wanted = new Set([1, pageCount, page - 1, page, page + 1]);
  if (page <= 3) [2, 3, 4].forEach((p) => wanted.add(p));
  if (page >= pageCount - 2)
    [pageCount - 1, pageCount - 2, pageCount - 3].forEach((p) => wanted.add(p));
  const pages = [...wanted].filter((p) => p >= 1 && p <= pageCount).sort((a, b) => a - b);
  const out: (number | null)[] = [];
  for (const [i, p] of pages.entries()) {
    if (i > 0 && p - pages[i - 1] > 1) out.push(null);
    out.push(p);
  }
  return out;
}

export interface PaginationProps extends Omit<React.ComponentProps<"nav">, "children"> {
  /** Current page, starting at 1. */
  page: number;
  pageCount: number;
  /** Builds the URL of a page, keeping the current filters: `(p) => `/explore/all?${qs({ ...filters, page: p })}``. */
  hrefFor: (page: number) => string;
}

/**
 * Link-based pagination for server-rendered lists (each page has its own URL). Renders nothing
 * when there is only one page. Phones get "Page 2 of 9" between the arrows instead of numbers.
 *
 * @example <Pagination page={page} pageCount={Math.ceil(total / PAGE_SIZE)} hrefFor={(p) => `/explore/all?page=${p}`} />
 */
export function Pagination({ page, pageCount, hrefFor, className, ...props }: PaginationProps) {
  if (pageCount <= 1) return null;
  const edge = cn(
    buttonVariants({ variant: "outline", size: "md" }),
    "w-10 px-0 pointer-coarse:w-11",
  );
  const disabledEdge = cn(edge, "pointer-events-none text-ink-disabled shadow-none");
  return (
    <nav
      aria-label="Pagination"
      data-slot="pagination"
      className={cn("flex items-center justify-center gap-1.5", className)}
      {...props}
    >
      {page > 1 ? (
        <Link href={hrefFor(page - 1)} rel="prev" aria-label="Previous page" className={edge}>
          <ChevronLeft aria-hidden />
        </Link>
      ) : (
        <span aria-hidden className={disabledEdge}>
          <ChevronLeft />
        </span>
      )}
      <p className="text-ink-secondary px-3 text-sm tabular-nums sm:hidden">
        Page {page} of {pageCount}
      </p>
      <ul className="hidden items-center gap-1 sm:flex">
        {pageWindow(page, pageCount).map((p, i) =>
          p === null ? (
            <li key={`gap-${i}`} aria-hidden className="text-ink-tertiary w-8 text-center">
              …
            </li>
          ) : (
            <li key={p}>
              <Link
                href={hrefFor(p)}
                aria-label={`Page ${p}`}
                aria-current={p === page ? "page" : undefined}
                className={cn(
                  buttonVariants({ variant: "ghost", size: "md" }),
                  "aria-[current=page]:bg-ink aria-[current=page]:text-ink-inverse min-w-10 px-2 tabular-nums pointer-coarse:min-w-11",
                )}
              >
                {p}
              </Link>
            </li>
          ),
        )}
      </ul>
      {page < pageCount ? (
        <Link href={hrefFor(page + 1)} rel="next" aria-label="Next page" className={edge}>
          <ChevronRight aria-hidden />
        </Link>
      ) : (
        <span aria-hidden className={disabledEdge}>
          <ChevronRight />
        </span>
      )}
    </nav>
  );
}

export interface LoadMoreProps extends Omit<ButtonProps, "variant"> {
  /** How many items are shown and how many exist, for the "Showing 24 of 310" line. */
  shown?: number;
  total?: number;
}

/**
 * "Load more" for lists that grow in place (feeds, comments). Pass `loading` while the next
 * page is on its way, and stop rendering it when there is nothing left.
 *
 * @example <LoadMore shown={items.length} total={total} loading={pending} onClick={loadNext} />
 */
export function LoadMore({
  shown,
  total,
  children = "Load more",
  className,
  ...props
}: LoadMoreProps) {
  return (
    <div data-slot="load-more" className={cn("flex flex-col items-center gap-3", className)}>
      {shown !== undefined && total !== undefined ? (
        <p className="text-ink-tertiary text-sm tabular-nums">
          Showing {shown.toLocaleString("en-US")} of {total.toLocaleString("en-US")}
        </p>
      ) : null}
      <Button variant="outline" {...props}>
        {children}
      </Button>
    </div>
  );
}
