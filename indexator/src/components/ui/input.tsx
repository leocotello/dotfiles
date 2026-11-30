import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils/cn";

/** Shared look of text-entry controls (Input, Textarea, Select trigger). */
export const fieldControlVariants = cva(
  [
    "w-full rounded-lg border border-line-strong bg-surface text-ink shadow-xs",
    "placeholder:text-ink-tertiary",
    "outline-2 -outline-offset-1 outline-transparent transition-[border-color,outline-color,background-color] duration-fast",
    "hover:border-ink-tertiary focus-visible:border-focus focus-visible:outline-focus",
    "aria-invalid:border-loss aria-invalid:focus-visible:outline-loss",
    "disabled:cursor-not-allowed disabled:border-line disabled:bg-sunken disabled:text-ink-disabled disabled:shadow-none",
  ],
  {
    variants: {
      // 16px text on touch devices keeps iOS from zooming into a focused field.
      size: {
        sm: "h-8 px-2.5 text-sm pointer-coarse:h-11 pointer-coarse:text-[1rem]",
        md: "h-10 px-3 text-base pointer-coarse:h-11 pointer-coarse:text-[1rem]",
        lg: "h-12 px-4 text-base pointer-coarse:text-[1rem]",
      },
    },
    defaultVariants: { size: "md" },
  },
);

export interface InputProps
  extends Omit<React.ComponentProps<"input">, "size">, VariantProps<typeof fieldControlVariants> {
  /** Decorative icon inside the field, on the left. */
  leading?: React.ReactNode;
  /** Content inside the field, on the right: a unit ("%"), or a small button (clear, reveal). */
  trailing?: React.ReactNode;
  /** Classes for the `<input>` itself; `className` styles the wrapper (use it for width). */
  inputClassName?: string;
}

/**
 * Single-line text field. Wrap it in `<Field>` to get a label, hint and error wired up.
 *
 * @example <Input type="search" placeholder="Search companies" leading={<Search />} />
 * @example <Input inputMode="decimal" trailing="%" className="w-28" />
 */
export function Input({
  size = "md",
  leading,
  trailing,
  className,
  inputClassName,
  type = "text",
  ...props
}: InputProps) {
  return (
    <div data-slot="input" className={cn("relative w-full", className)}>
      {leading ? (
        <span
          aria-hidden
          className="text-ink-tertiary pointer-events-none absolute inset-y-0 left-0 grid w-10 place-items-center [&_svg]:size-[1.125rem]"
        >
          {leading}
        </span>
      ) : null}
      <input
        type={type}
        className={cn(
          fieldControlVariants({ size }),
          leading && "pl-10",
          trailing && "pr-10",
          inputClassName,
        )}
        {...props}
      />
      {trailing ? (
        <span className="text-ink-tertiary absolute inset-y-0 right-0 flex min-w-10 items-center justify-center px-1 text-sm [&_svg]:size-[1.125rem]">
          {trailing}
        </span>
      ) : null}
    </div>
  );
}
