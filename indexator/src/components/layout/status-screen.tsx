import Link from "next/link";

import { Logo } from "@/components/brand/logo";
import { cn } from "@/lib/utils/cn";

export interface StatusScreenProps extends Omit<React.ComponentProps<"div">, "title"> {
  /** Short status above the title: "404", "Error". */
  eyebrow: string;
  title: React.ReactNode;
  body: React.ReactNode;
  /** Ways forward: one primary `<Button>` and one or two quieter ones. */
  actions: React.ReactNode;
  /** Small print under the actions (an error reference). */
  footnote?: React.ReactNode;
  /**
   * `page` (default) is a standalone screen with the logo, for boundaries that render outside the
   * app shell. `inline` drops the logo and the full-height frame, for use inside the shell.
   */
  variant?: "page" | "inline";
}

/**
 * The branded full-page message behind not-found and error boundaries.
 *
 * @example
 * // src/app/(app)/some-route/not-found.tsx
 * <StatusScreen variant="inline" eyebrow="404" title="Index not found" body="…" actions={…} />
 */
export function StatusScreen({
  eyebrow,
  title,
  body,
  actions,
  footnote,
  variant = "page",
  className,
  ...props
}: StatusScreenProps) {
  const content = (
    <div className="flex max-w-xl flex-col items-start gap-6">
      <p className="text-ink-tertiary font-mono text-sm">{eyebrow}</p>
      <div className="flex flex-col gap-3">
        <h1 className="display-lg text-ink sm:display-xl text-balance">{title}</h1>
        <p className="text-ink-secondary max-w-md text-lg text-pretty">{body}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">{actions}</div>
      {footnote ? <p className="text-ink-tertiary font-mono text-xs">{footnote}</p> : null}
    </div>
  );

  if (variant === "inline") {
    return (
      <div
        data-slot="status-screen"
        className={cn("px-gutter py-16 lg:py-24", className)}
        {...props}
      >
        <div className="mx-auto w-full max-w-(--content-max)">{content}</div>
      </div>
    );
  }
  return (
    <div
      data-slot="status-screen"
      className={cn("bg-paper px-gutter pt-safe pb-safe flex min-h-dvh flex-col", className)}
      {...props}
    >
      <header className="mx-auto flex h-(--topbar-h) w-full max-w-(--content-max) items-center">
        <Link
          href="/"
          aria-label="Indexator home"
          className="focus-ring hit-area text-ink -mx-1 inline-flex rounded-md p-1"
        >
          <Logo height={20} title={null} />
        </Link>
      </header>
      <main className="mx-auto flex w-full max-w-(--content-max) flex-1 flex-col justify-center py-16">
        {content}
      </main>
    </div>
  );
}
