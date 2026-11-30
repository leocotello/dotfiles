import { RotateCw, TriangleAlert } from "lucide-react";

import { cn } from "@/lib/utils/cn";

import { Button } from "./button";

export interface ErrorStateProps extends Omit<React.ComponentProps<"div">, "title"> {
  title?: React.ReactNode;
  body?: React.ReactNode;
  /** Try again in place (client components: an error boundary's `retry`, a refetch…). */
  onRetry?: () => void;
  retryLabel?: string;
  /** Extra way out next to (or instead of) retry, e.g. a link home. */
  action?: React.ReactNode;
  /** Reference shown in small print so a user can quote it (an error digest). */
  reference?: string;
  size?: "sm" | "md";
  framed?: boolean;
}

/**
 * What a region shows when loading it failed. Plain words, no blame, and a way to recover.
 *
 * @example <ErrorState body="We could not load this chart." onRetry={retry} />
 */
export function ErrorState({
  title = "Something went wrong",
  body = "This part of the page could not be loaded. Please try again.",
  onRetry,
  retryLabel = "Try again",
  action,
  reference,
  size = "md",
  framed = false,
  className,
  ...props
}: ErrorStateProps) {
  return (
    <div
      role="alert"
      data-slot="error-state"
      className={cn(
        "flex flex-col items-center justify-center text-center",
        size === "md" ? "gap-4 px-6 py-12 sm:py-16" : "gap-3 px-4 py-8",
        framed && "border-line-strong rounded-xl border border-dashed",
        className,
      )}
      {...props}
    >
      <div
        aria-hidden
        className={cn(
          "bg-warning-subtle text-warning grid place-items-center rounded-full",
          size === "md" ? "size-12 [&_svg]:size-5" : "size-10 [&_svg]:size-[1.125rem]",
        )}
      >
        <TriangleAlert />
      </div>
      <div className="flex max-w-sm flex-col gap-1.5">
        <p className={cn("text-ink", size === "md" ? "heading-md" : "heading-sm")}>{title}</p>
        <p className="text-ink-secondary text-sm text-pretty">{body}</p>
      </div>
      {onRetry || action ? (
        <div className="mt-1 flex flex-wrap items-center justify-center gap-2">
          {onRetry ? (
            <Button
              variant="outline"
              size={size === "md" ? "md" : "sm"}
              leadingIcon={<RotateCw />}
              onClick={onRetry}
            >
              {retryLabel}
            </Button>
          ) : null}
          {action}
        </div>
      ) : null}
      {reference ? (
        <p className="text-2xs text-ink-tertiary font-mono">Reference: {reference}</p>
      ) : null}
    </div>
  );
}
