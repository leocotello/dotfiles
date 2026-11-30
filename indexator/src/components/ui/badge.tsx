import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils/cn";

export const badgeVariants = cva(
  "inline-flex shrink-0 items-center gap-1 rounded-full font-medium whitespace-nowrap [&_svg]:size-3 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        neutral: "bg-fill text-ink-secondary",
        outline: "border border-line-strong text-ink-secondary",
        accent: "bg-accent-subtle text-accent-ink",
        gain: "bg-gain-subtle text-gain",
        loss: "bg-loss-subtle text-loss",
        warning: "bg-warning-subtle text-warning",
        info: "bg-info-subtle text-info",
        /** The colour of the surrounding `data-index-color`. */
        index: "bg-ix-subtle text-ix-ink",
        solid: "bg-ink text-ink-inverse",
      },
      size: {
        sm: "h-5 px-2 text-2xs",
        md: "h-6 px-2.5 text-xs",
      },
    },
    defaultVariants: { variant: "neutral", size: "md" },
  },
);

export interface BadgeProps
  extends React.ComponentProps<"span">, VariantProps<typeof badgeVariants> {
  /** Small icon before the text. */
  icon?: React.ReactNode;
}

/**
 * A static label: status, category, count. Not interactive — for a toggle use `FilterChip`,
 * for data-provenance labels use `DataBadge`.
 *
 * @example <Badge variant="accent">Editor's pick</Badge>
 */
export function Badge({ variant, size, icon, className, children, ...props }: BadgeProps) {
  return (
    <span data-slot="badge" className={cn(badgeVariants({ variant, size }), className)} {...props}>
      {icon}
      {children}
    </span>
  );
}
