import { cn } from "@/lib/utils/cn";

/** A keyboard key, e.g. `<Kbd>⌘</Kbd><Kbd>K</Kbd>`. */
export function Kbd({ className, ...props }: React.ComponentProps<"kbd">) {
  return (
    <kbd
      data-slot="kbd"
      className={cn(
        "border-line bg-surface text-2xs text-ink-secondary inline-flex h-5 min-w-5 items-center justify-center rounded-sm border px-1 font-sans font-medium shadow-xs",
        className,
      )}
      {...props}
    />
  );
}
