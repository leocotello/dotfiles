import { cn } from "@/lib/utils/cn";

export interface EmptyStateProps extends Omit<React.ComponentProps<"div">, "title"> {
  /** A lucide icon element. */
  icon?: React.ReactNode;
  title: React.ReactNode;
  /** One or two plain sentences: what belongs here and how to get it. */
  body?: React.ReactNode;
  /** The way forward: one `<Button>` (optionally a second, quieter one). */
  action?: React.ReactNode;
  size?: "sm" | "md";
  /** Draw a dashed frame — for an empty region inside a page that otherwise has content. */
  framed?: boolean;
}

/**
 * What a screen shows when there is nothing to show yet. Always say what will appear here and
 * offer the next step.
 *
 * @example
 * <EmptyState icon={<Bookmark />} title="Nothing saved yet"
 *   body="Save an index to find it here later."
 *   action={<Button asChild><Link href="/explore">Explore indices</Link></Button>} />
 */
export function EmptyState({
  icon,
  title,
  body,
  action,
  size = "md",
  framed = false,
  className,
  children,
  ...props
}: EmptyStateProps) {
  return (
    <div
      data-slot="empty-state"
      className={cn(
        "flex flex-col items-center justify-center text-center",
        size === "md" ? "gap-4 px-6 py-12 sm:py-16" : "gap-3 px-4 py-8",
        framed && "border-line-strong rounded-xl border border-dashed",
        className,
      )}
      {...props}
    >
      {icon ? (
        <div
          aria-hidden
          className={cn(
            "bg-fill text-ink-secondary grid place-items-center rounded-full",
            size === "md" ? "size-12 [&_svg]:size-5" : "size-10 [&_svg]:size-[1.125rem]",
          )}
        >
          {icon}
        </div>
      ) : null}
      <div className="flex max-w-sm flex-col gap-1.5">
        <p className={cn("text-ink", size === "md" ? "heading-md" : "heading-sm")}>{title}</p>
        {body ? <p className="text-ink-secondary text-sm text-pretty">{body}</p> : null}
      </div>
      {children}
      {action ? (
        <div className="mt-1 flex flex-wrap items-center justify-center gap-2">{action}</div>
      ) : null}
    </div>
  );
}
