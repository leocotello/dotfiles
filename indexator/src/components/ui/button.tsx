import { Slot } from "radix-ui";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils/cn";

import { Spinner } from "./spinner";
import { Tooltip } from "./tooltip";

/**
 * Shared look of every button-like control. Use it directly for the rare element that must look
 * like a button but cannot be one (`<summary className={buttonVariants({ variant: "ghost" })}>`).
 */
export const buttonVariants = cva(
  [
    "focus-ring relative inline-flex shrink-0 items-center justify-center gap-2 rounded-lg font-medium whitespace-nowrap select-none",
    "transition-[background-color,border-color,color,box-shadow] duration-fast",
    "disabled:pointer-events-none aria-disabled:pointer-events-none",
    "[&_svg]:pointer-events-none [&_svg]:shrink-0",
  ],
  {
    variants: {
      variant: {
        primary:
          "bg-accent text-on-accent shadow-xs hover:bg-accent-hover active:bg-accent-pressed disabled:bg-fill disabled:text-ink-disabled disabled:shadow-none",
        secondary:
          "bg-fill text-ink hover:bg-fill-hover active:bg-fill-pressed disabled:text-ink-disabled",
        outline:
          "border border-line-strong bg-surface text-ink shadow-xs hover:bg-sunken active:bg-sunken disabled:text-ink-disabled disabled:shadow-none",
        ghost: "text-ink hover:bg-fill active:bg-fill-hover disabled:text-ink-disabled",
        danger:
          "bg-danger text-on-danger shadow-xs hover:bg-danger-hover active:bg-danger-hover disabled:bg-fill disabled:text-ink-disabled disabled:shadow-none",
      },
      size: {
        sm: "hit-area h-8 px-3 text-sm [&_svg]:size-4",
        md: "h-10 px-4 text-base pointer-coarse:h-11 [&_svg]:size-[1.125rem]",
        lg: "h-12 px-5 text-base [&_svg]:size-5",
      },
      fullWidth: { true: "w-full" },
      loading: { true: "text-transparent" },
    },
    defaultVariants: { variant: "primary", size: "md" },
  },
);

const iconButtonSizes = {
  sm: "w-8 px-0",
  md: "w-10 px-0 pointer-coarse:w-11",
  lg: "w-12 px-0",
} as const;

const spinnerTone = {
  primary: "text-on-accent",
  danger: "text-on-danger",
  secondary: "text-ink",
  outline: "text-ink",
  ghost: "text-ink",
} as const;

type ButtonVariants = Omit<VariantProps<typeof buttonVariants>, "loading" | "fullWidth">;

export interface ButtonProps extends React.ComponentProps<"button">, ButtonVariants {
  /** Render the child element (e.g. a Next `<Link>`) with the button's styling instead of a `<button>`. */
  asChild?: boolean;
  /** Shows a spinner over the label, keeps the width, and blocks clicks. */
  loading?: boolean;
  /** Icon before the label (a lucide icon element). */
  leadingIcon?: React.ReactNode;
  /** Icon after the label. */
  trailingIcon?: React.ReactNode;
  fullWidth?: boolean;
}

/**
 * The button. `primary` is the single most important action of a view; everything else is
 * `secondary`, `outline` or `ghost`. `danger` is for destructive confirmations only.
 *
 * @example <Button leadingIcon={<Plus />}>Create index</Button>
 * @example <Button asChild variant="outline"><Link href="/explore">Explore</Link></Button>
 * @example <Button type="submit" loading={pending}>Save</Button>
 */
export function Button({
  variant = "primary",
  size = "md",
  asChild = false,
  loading = false,
  fullWidth = false,
  leadingIcon,
  trailingIcon,
  className,
  children,
  disabled,
  type,
  onClick,
  ...props
}: ButtonProps) {
  const Comp = asChild ? Slot.Root : "button";
  return (
    <Comp
      data-slot="button"
      className={cn(buttonVariants({ variant, size, fullWidth, loading }), className)}
      aria-busy={loading || undefined}
      aria-disabled={loading || undefined}
      onClick={loading ? (event: React.MouseEvent) => event.preventDefault() : onClick}
      {...(asChild ? {} : { type: type ?? "button", disabled })}
      {...props}
    >
      {leadingIcon}
      <Slot.Slottable>{children}</Slot.Slottable>
      {trailingIcon}
      {loading ? (
        <span
          className={cn(
            "absolute inset-0 grid place-items-center",
            spinnerTone[variant ?? "primary"],
          )}
        >
          <Spinner size={size === "lg" ? "md" : "sm"} label="Working" />
        </span>
      ) : null}
    </Comp>
  );
}

export interface IconButtonProps extends Omit<
  ButtonProps,
  "leadingIcon" | "trailingIcon" | "fullWidth" | "aria-label"
> {
  /** Required: an icon-only control has no visible name. */
  "aria-label": string;
  /** Show the label in a tooltip on hover and keyboard focus. Pass a string to show different text. */
  tooltip?: boolean | string;
}

/**
 * A square, icon-only button. `aria-label` is mandatory.
 *
 * @example <IconButton aria-label="Share index" variant="ghost" tooltip><Share2 /></IconButton>
 */
export function IconButton({
  variant = "ghost",
  size = "md",
  tooltip = false,
  className,
  ...props
}: IconButtonProps) {
  const button = (
    <Button
      variant={variant}
      size={size}
      className={cn(iconButtonSizes[size ?? "md"], className)}
      {...props}
    />
  );
  if (!tooltip) return button;
  return <Tooltip content={tooltip === true ? props["aria-label"] : tooltip}>{button}</Tooltip>;
}
