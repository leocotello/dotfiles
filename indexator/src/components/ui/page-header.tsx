import Link from "next/link";
import { ArrowLeft } from "lucide-react";

import { cn } from "@/lib/utils/cn";

export interface PageHeaderProps extends Omit<React.ComponentProps<"header">, "title"> {
  /** The page's `<h1>`. */
  title: React.ReactNode;
  /** One or two sentences under the title. */
  description?: React.ReactNode;
  /** Small line above the title (a category, a status badge). */
  eyebrow?: React.ReactNode;
  /** Buttons on the right (below the text on phones). Keep to one primary action. */
  actions?: React.ReactNode;
  /** A way back up, shown above the title: `{ href: "/library", label: "My indices" }`. */
  back?: { href: string; label: string };
  /**
   * `display` (default) sets the title in the display serif — the editorial voice of browse and
   * content pages. `sans` is for utility pages (settings, forms).
   */
  titleStyle?: "display" | "sans";
}

/**
 * The top of a page: optional back link, title, description, actions. Extra children render
 * below (typically `LinkTabs` or filters).
 *
 * @example
 * <PageHeader title="Explore" description="Indices built by the community, grouped by theme."
 *   actions={<Button asChild leadingIcon={<Plus />}><Link href="/create">Create index</Link></Button>} />
 */
export function PageHeader({
  title,
  description,
  eyebrow,
  actions,
  back,
  titleStyle = "display",
  className,
  children,
  ...props
}: PageHeaderProps) {
  return (
    <header data-slot="page-header" className={cn("flex flex-col gap-5", className)} {...props}>
      {back ? (
        <Link
          href={back.href}
          className="focus-ring hit-area text-ink-secondary duration-fast hover:text-ink -ml-1 inline-flex h-8 items-center gap-1.5 self-start rounded-md px-1 text-sm font-medium transition-colors"
        >
          <ArrowLeft aria-hidden className="size-4" />
          {back.label}
        </Link>
      ) : null}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between sm:gap-8">
        <div className="flex min-w-0 flex-col gap-2">
          {eyebrow ? <div className="eyebrow text-ink-tertiary">{eyebrow}</div> : null}
          <h1
            className={cn(
              "text-ink text-balance",
              titleStyle === "display"
                ? "display-md lg:display-lg"
                : "text-2xl font-semibold tracking-tight",
            )}
          >
            {title}
          </h1>
          {description ? (
            <p className="text-ink-secondary max-w-2xl text-lg text-pretty">{description}</p>
          ) : null}
        </div>
        {actions ? (
          <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>
        ) : null}
      </div>
      {children}
    </header>
  );
}
