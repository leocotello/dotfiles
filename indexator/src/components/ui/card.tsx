import Link from "next/link";
import { Slot } from "radix-ui";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils/cn";

export const cardVariants = cva("rounded-xl border border-line bg-surface text-ink", {
  variants: {
    /** `interactive` adds hover and focus-within feedback; put a `<CardLink>` inside to make it clickable. */
    interactive: {
      true: "group/card relative shadow-xs transition-[border-color,box-shadow] duration-base hover:border-line-strong hover:shadow-sm has-[[data-slot=card-link]:focus-visible]:border-focus has-[[data-slot=card-link]:focus-visible]:outline-2 has-[[data-slot=card-link]:focus-visible]:outline-offset-2 has-[[data-slot=card-link]:focus-visible]:outline-focus",
      false: "shadow-xs",
    },
    padding: {
      none: "",
      sm: "p-4",
      md: "p-5",
      lg: "p-6 sm:p-8",
    },
    /** `sunken` is a quiet well (no border, no shadow) for secondary groupings inside a page. */
    tone: {
      surface: "",
      sunken: "border-transparent bg-sunken shadow-none",
    },
  },
  defaultVariants: { interactive: false, padding: "md", tone: "surface" },
});

export interface CardProps extends React.ComponentProps<"div">, VariantProps<typeof cardVariants> {
  asChild?: boolean;
}

/**
 * The basic surface: white on paper, hairline border, 14px radius.
 *
 * A clickable card must not be one big `<a>` when it also contains buttons (follow, save). Use
 * `interactive` + `<CardLink>` instead: the link stretches over the card, and other controls
 * inside sit above it with `relative z-10`.
 *
 * @example
 * <Card interactive>
 *   <h3 className="display-xs"><CardLink href={`/i/${slug}`}>{name}</CardLink></h3>
 *   <FollowButton className="relative z-10" />
 * </Card>
 */
export function Card({
  interactive,
  padding,
  tone,
  asChild = false,
  className,
  ...props
}: CardProps) {
  const Comp = asChild ? Slot.Root : "div";
  return (
    <Comp
      data-slot="card"
      className={cn(cardVariants({ interactive, padding, tone }), className)}
      {...props}
    />
  );
}

/** A link whose hit area covers its nearest `Card interactive`. Its text is the card's accessible name. */
export function CardLink({ className, ...props }: React.ComponentProps<typeof Link>) {
  return (
    <Link
      data-slot="card-link"
      className={cn("outline-none after:absolute after:inset-0 after:rounded-xl", className)}
      {...props}
    />
  );
}

export function CardHeader({ className, ...props }: React.ComponentProps<"div">) {
  return <div className={cn("flex items-start justify-between gap-4", className)} {...props} />;
}

export function CardTitle({ className, ...props }: React.ComponentProps<"h3">) {
  return <h3 className={cn("heading-md text-ink", className)} {...props} />;
}

export function CardDescription({ className, ...props }: React.ComponentProps<"p">) {
  return <p className={cn("text-ink-secondary text-sm", className)} {...props} />;
}

export function CardFooter({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "border-line mt-4 flex items-center justify-between gap-3 border-t pt-4",
        className,
      )}
      {...props}
    />
  );
}
