import { Link2, TriangleAlert } from "lucide-react";

import { PageContainer } from "@/components/layout";
import { PageHeader } from "@/components/ui";
import { cn } from "@/lib/utils/cn";

export interface TocItem {
  /** The section's `id` (the anchor). */
  id: string;
  label: string;
}

export interface LongformProps {
  eyebrow?: React.ReactNode;
  title: React.ReactNode;
  description?: React.ReactNode;
  /** Sections in page order; drives the table of contents. */
  toc: readonly TocItem[];
  /** Shown above the first section, e.g. the template notice of a legal page. */
  notice?: React.ReactNode;
  children: React.ReactNode;
}

/** Typography for running text inside an article: paragraphs, lists, emphasis, sub-headings. */
const PROSE = cn(
  "text-ink-secondary text-base",
  "[&_p]:leading-7 [&_p]:text-pretty",
  "[&_ul]:flex [&_ul]:list-disc [&_ul]:flex-col [&_ul]:gap-2 [&_ul]:pl-5 [&_ul]:leading-7",
  "[&_ol]:flex [&_ol]:list-decimal [&_ol]:flex-col [&_ol]:gap-2 [&_ol]:pl-5 [&_ol]:leading-7",
  "[&_li]:marker:text-ink-tertiary [&_li]:pl-1",
  "[&_strong]:text-ink [&_strong]:font-medium",
  "[&_h3]:heading-sm [&_h3]:text-ink [&_h3]:mt-2",
);

function TocLinks({ toc }: { toc: readonly TocItem[] }) {
  return (
    <ol className="flex flex-col gap-0.5">
      {toc.map((item) => (
        <li key={item.id}>
          <a
            href={`#${item.id}`}
            className="flex min-h-9 items-center rounded-md px-2 text-sm text-ink-secondary focus-ring transition-colors duration-fast hover:bg-fill hover:text-ink pointer-coarse:min-h-11"
          >
            {item.label}
          </a>
        </li>
      ))}
    </ol>
  );
}

/**
 * The frame of a long-form page (methodology, data, legal): page header, a sticky table of
 * contents beside the text on desktop, a collapsible one above it on phones, and a comfortable
 * reading measure. Children are `LongformSection`s.
 */
export function Longform({ eyebrow, title, description, toc, notice, children }: LongformProps) {
  return (
    <PageContainer>
      <PageHeader eyebrow={eyebrow} title={title} description={description} />
      <div className="flex flex-col gap-8 lg:grid lg:grid-cols-[13rem_minmax(0,1fr)] lg:gap-14">
        <nav aria-label="On this page" className="hidden lg:block">
          <div className="sticky top-[calc(var(--topbar-h)+1.5rem)] flex flex-col gap-2">
            <p className="px-2 eyebrow text-ink-tertiary">On this page</p>
            <TocLinks toc={toc} />
          </div>
        </nav>
        <div className="flex min-w-0 flex-col gap-8">
          {notice}
          <details className="group rounded-lg border border-line bg-surface lg:hidden">
            <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between rounded-lg px-4 text-sm font-medium text-ink focus-ring [&::-webkit-details-marker]:hidden">
              On this page
              <span
                aria-hidden
                className="text-ink-tertiary transition-transform duration-fast group-open:rotate-45"
              >
                +
              </span>
            </summary>
            <nav aria-label="On this page" className="border-t border-line p-2">
              <TocLinks toc={toc} />
            </nav>
          </details>
          <article className={cn("flex max-w-[68ch] flex-col gap-12", PROSE)}>{children}</article>
        </div>
      </div>
    </PageContainer>
  );
}

export interface LongformSectionProps extends Omit<React.ComponentProps<"section">, "title"> {
  id: string;
  title: string;
}

/** One titled section with a copyable anchor link (`#id`). */
export function LongformSection({
  id,
  title,
  className,
  children,
  ...props
}: LongformSectionProps) {
  return (
    <section
      id={id}
      aria-labelledby={`${id}-title`}
      className={cn("flex scroll-mt-24 flex-col gap-4", className)}
      {...props}
    >
      <h2 id={`${id}-title`} className="group flex items-center gap-2 heading-lg text-ink">
        {title}
        <a
          href={`#${id}`}
          aria-label={`Link to “${title}”`}
          className="inline-flex size-7 items-center justify-center rounded-md text-ink-tertiary opacity-0 focus-ring transition-opacity duration-fast group-hover:opacity-100 hover:text-accent-ink focus-visible:opacity-100 pointer-coarse:opacity-100"
        >
          <Link2 aria-hidden className="size-4" />
        </a>
      </h2>
      {children}
    </section>
  );
}

/** A formula or calculation, set in mono on a sunken panel; scrolls sideways on narrow screens. */
export function Formula({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    // Focusable so keyboard users can scroll a formula that is wider than a phone screen.
    <pre
      tabIndex={0}
      className={cn(
        "overflow-x-auto rounded-md border border-line bg-sunken px-4 py-3 font-mono text-sm leading-6 whitespace-pre text-ink focus-ring",
        className,
      )}
    >
      {children}
    </pre>
  );
}

/** A note set apart from the running text (assumptions, caveats). */
export function Callout({
  title,
  children,
  tone = "neutral",
  className,
}: {
  title?: string;
  children: React.ReactNode;
  tone?: "neutral" | "warning";
  className?: string;
}) {
  return (
    <aside
      className={cn(
        "flex flex-col gap-1.5 rounded-lg border px-4 py-3 text-sm leading-6",
        tone === "warning"
          ? "border-line bg-warning-subtle text-ink"
          : "border-line bg-sunken text-ink-secondary",
        className,
      )}
    >
      {title ? <p className="font-medium text-ink">{title}</p> : null}
      <div className="flex flex-col gap-2">{children}</div>
    </aside>
  );
}

/** The visible notice that heads every legal page: a template, not reviewed by a lawyer. */
export function TemplateNotice({ updated }: { updated: string }) {
  return (
    <aside
      role="note"
      aria-label="About this document"
      className="flex max-w-[68ch] gap-3 rounded-lg border border-line bg-warning-subtle px-4 py-3 text-sm leading-6 text-ink"
    >
      <TriangleAlert aria-hidden className="mt-1 size-4 shrink-0 text-warning" />
      <div className="flex flex-col gap-1">
        <p className="font-medium">Starter template — not reviewed by a lawyer</p>
        <p className="text-ink-secondary">
          This text describes Indexator as it is built today, in plain language. It has not been
          reviewed by a lawyer, it is not legal advice, and it must be reviewed and completed for
          the jurisdictions the service operates in before it is relied on. Last updated {updated}.
        </p>
      </div>
    </aside>
  );
}
