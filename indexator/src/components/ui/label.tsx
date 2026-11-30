import { cn } from "@/lib/utils/cn";

export interface LabelProps extends React.ComponentProps<"label"> {
  /** Appends a quiet "Optional" marker. Required is the default and is not marked. */
  optional?: boolean;
}

/** Form label. Usually rendered for you by `<Field>`. */
export function Label({ optional = false, className, children, ...props }: LabelProps) {
  return (
    <label
      data-slot="label"
      className={cn("text-ink inline-flex items-baseline gap-1.5 text-sm font-medium", className)}
      {...props}
    >
      {children}
      {optional ? <span className="text-ink-tertiary text-xs font-normal">Optional</span> : null}
    </label>
  );
}
