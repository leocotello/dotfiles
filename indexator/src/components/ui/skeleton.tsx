import { cn } from "@/lib/utils/cn";

/**
 * Loading placeholders. They are the `fallback` of every `<Suspense>` boundary, so build them to
 * match the layout they stand in for (same heights, same grid) — the page must not jump when the
 * real content arrives.
 */

/** One grey block. Size it with utilities: `<Skeleton className="h-6 w-40" />`. */
export function Skeleton({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      aria-hidden
      data-slot="skeleton"
      className={cn("animate-skeleton bg-fill-hover rounded-md", className)}
      {...props}
    />
  );
}

interface PresetProps extends Omit<React.ComponentProps<"div">, "children"> {
  /** What is loading, for screen readers. */
  label?: string;
}

function Status({
  label = "Loading",
  className,
  children,
  ...props
}: PresetProps & { children: React.ReactNode }) {
  return (
    <div role="status" className={className} {...props}>
      <span className="sr-only">{label}</span>
      {children}
    </div>
  );
}

const LINE_WIDTHS = ["w-full", "w-11/12", "w-4/5", "w-full", "w-2/3"] as const;

/** A paragraph: `lines` text lines, the last one short. */
export function SkeletonText({ lines = 3, className, ...props }: PresetProps & { lines?: number }) {
  return (
    <Status className={cn("flex flex-col gap-2.5", className)} {...props}>
      {Array.from({ length: lines }, (_, i) => (
        <Skeleton
          key={i}
          className={cn(
            "h-3.5",
            i === lines - 1 && lines > 1 ? "w-1/2" : LINE_WIDTHS[i % LINE_WIDTHS.length],
          )}
        />
      ))}
    </Status>
  );
}

/** A card-shaped placeholder: title, two lines, a chart band and a footer row. */
export function SkeletonCard({ className, ...props }: PresetProps) {
  return (
    <Status
      className={cn("border-line bg-surface flex flex-col gap-4 rounded-xl border p-5", className)}
      {...props}
    >
      <div className="flex items-center gap-3">
        <Skeleton className="size-10 rounded-lg" />
        <div className="flex flex-1 flex-col gap-2">
          <Skeleton className="h-4 w-2/3" />
          <Skeleton className="h-3 w-1/3" />
        </div>
      </div>
      <Skeleton className="h-16 w-full" />
      <div className="flex items-center justify-between">
        <Skeleton className="h-3.5 w-24" />
        <Skeleton className="h-3.5 w-16" />
      </div>
    </Status>
  );
}

/** A table placeholder: a header row and `rows` body rows of `columns` cells. */
export function SkeletonTable({
  rows = 5,
  columns = 4,
  className,
  ...props
}: PresetProps & { rows?: number; columns?: number }) {
  return (
    <Status className={cn("w-full", className)} {...props}>
      <div className="border-line flex gap-4 border-b pb-3">
        {Array.from({ length: columns }, (_, c) => (
          <Skeleton key={c} className={cn("h-3", c === 0 ? "w-1/3" : "flex-1")} />
        ))}
      </div>
      {Array.from({ length: rows }, (_, r) => (
        <div key={r} className="border-line flex items-center gap-4 border-b py-4 last:border-b-0">
          {Array.from({ length: columns }, (_, c) => (
            <Skeleton key={c} className={cn("h-4", c === 0 ? "w-1/3" : "flex-1")} />
          ))}
        </div>
      ))}
    </Status>
  );
}
