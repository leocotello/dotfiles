import { cn } from "@/lib/utils/cn";

const WIDTHS = {
  /** Reading and forms: settings, legal, about pages. */
  narrow: "max-w-2xl",
  /** Focused work with a side column: the builder, an index page. */
  medium: "max-w-5xl",
  /** Browse pages and dashboards (1200px). */
  default: "max-w-(--content-max)",
} as const;

export interface PageContainerProps extends React.ComponentProps<"div"> {
  width?: keyof typeof WIDTHS;
}

/**
 * The frame of every page inside the app shell: centres the content, applies the page gutters
 * (16 / 24 / 32 / 40px by breakpoint) and spaces its children by the section gap (40px, 56px on
 * desktop). A page is `<PageContainer><PageHeader … /><PageSection>…</PageSection>…</PageContainer>`.
 */
export function PageContainer({ width = "default", className, ...props }: PageContainerProps) {
  return (
    <div
      data-slot="page"
      className={cn(
        "gap-section px-gutter mx-auto flex w-full flex-col pt-6 pb-12 lg:pt-10 lg:pb-16",
        WIDTHS[width],
        className,
      )}
      {...props}
    />
  );
}

/**
 * One section of a page: a `SectionHeader` and its content, 16px apart (20px on desktop).
 * Name it with `aria-labelledby` pointing at the header's `headingId`.
 */
export function PageSection({ className, ...props }: React.ComponentProps<"section">) {
  return (
    <section
      data-slot="page-section"
      className={cn("flex flex-col gap-4 lg:gap-5", className)}
      {...props}
    />
  );
}
