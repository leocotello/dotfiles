import Link from "next/link";
import { ArrowRight } from "lucide-react";

import { cn } from "@/lib/utils/cn";

export interface SectionHeaderProps extends Omit<React.ComponentProps<"div">, "title"> {
  title: React.ReactNode;
  /** One line under the title. */
  description?: React.ReactNode;
  /** Destination of the "See all" link. Omit when there is nothing more to see. */
  href?: string;
  /** Text of that link. Make it specific when you can: "All trending indices". */
  linkLabel?: string;
  /** Controls on the right instead of (or before) the link: a `SegmentedControl`, a `DataBadge`. */
  actions?: React.ReactNode;
  /** Heading level. Sections directly under the page title are `h2`. */
  as?: "h2" | "h3";
  /** `id` for the heading, so a `<section aria-labelledby>` can point at it. */
  headingId?: string;
}

/**
 * Title row of a page section, with an optional "See all" link.
 *
 * @example
 * <section aria-labelledby="trending" className="flex flex-col gap-4">
 *   <SectionHeader headingId="trending" title="Trending" href="/explore/all?sort=trending" />
 *   …
 * </section>
 */
export function SectionHeader({
  title,
  description,
  href,
  linkLabel = "See all",
  actions,
  as: Heading = "h2",
  headingId,
  className,
  ...props
}: SectionHeaderProps) {
  return (
    <div
      data-slot="section-header"
      className={cn("flex items-end justify-between gap-4", className)}
      {...props}
    >
      <div className="flex min-w-0 flex-col gap-1">
        <Heading
          id={headingId}
          className={cn("text-ink", Heading === "h2" ? "heading-lg" : "heading-md")}
        >
          {title}
        </Heading>
        {description ? <p className="text-ink-secondary text-sm">{description}</p> : null}
      </div>
      {actions || href ? (
        <div className="flex shrink-0 items-center gap-3">
          {actions}
          {href ? (
            <Link
              href={href}
              className="focus-ring hit-area group text-accent-ink -mr-1 inline-flex h-8 items-center gap-1 rounded-md px-1 text-sm font-medium"
            >
              {linkLabel}
              <ArrowRight
                aria-hidden
                className="duration-fast size-4 transition-transform group-hover:translate-x-0.5"
              />
            </Link>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
