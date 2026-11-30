import { cn } from "@/lib/utils/cn";

const SIZES = { xs: "size-3.5", sm: "size-4", md: "size-5", lg: "size-7" } as const;

export interface SpinnerProps extends Omit<React.ComponentProps<"svg">, "children"> {
  size?: keyof typeof SIZES;
  /** Announced to screen readers. Pass `null` when a parent already announces the busy state. */
  label?: string | null;
}

/** Indeterminate progress. Inherits `currentColor`. */
export function Spinner({ size = "sm", label = "Loading", className, ...props }: SpinnerProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={cn("shrink-0 animate-spin", SIZES[size], className)}
      {...(label === null ? { "aria-hidden": true } : { role: "status", "aria-label": label })}
      {...props}
    >
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.22" strokeWidth="2.5" />
      <path
        d="M21 12a9 9 0 0 0-9-9"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
      />
    </svg>
  );
}
