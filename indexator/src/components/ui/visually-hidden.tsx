import { cn } from "@/lib/utils/cn";

/** Text for assistive technology only (e.g. the name of an icon-only link, a table caption). */
export function VisuallyHidden({ className, ...props }: React.ComponentProps<"span">) {
  return <span className={cn("sr-only", className)} {...props} />;
}
