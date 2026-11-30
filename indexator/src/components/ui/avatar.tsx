"use client";

import { Avatar as AvatarPrimitive } from "radix-ui";

import { colorFromSeed, type IndexColor } from "@/lib/domain/colors";
import { cn } from "@/lib/utils/cn";

const SIZES = {
  xs: "size-5 text-[0.5625rem]",
  sm: "size-6 text-2xs",
  md: "size-8 text-xs",
  lg: "size-10 text-sm",
  xl: "size-14 text-lg",
  "2xl": "size-20 text-2xl",
} as const;

/** Up to two initials: first letters of the first and last word. */
function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";
  const first = Array.from(words[0])[0] ?? "";
  const last = words.length > 1 ? (Array.from(words[words.length - 1])[0] ?? "") : "";
  return (first + last).toUpperCase();
}

export interface AvatarProps extends Omit<React.ComponentProps<"span">, "children" | "color"> {
  /** Display name: source of the initials and of the image's alt text. */
  name: string;
  /** Image URL. When missing or broken the initials show. */
  src?: string | null;
  /** The profile's avatar colour (`users.avatarColor`). Defaults to a stable colour derived from the name. */
  color?: IndexColor | string | null;
  size?: keyof typeof SIZES;
  /** Hide from assistive tech when the name is printed right next to the avatar. */
  decorative?: boolean;
}

/**
 * A person's picture, or their initials on their avatar colour.
 *
 * @example <Avatar name={user.displayName} src={user.avatarUrl} color={user.avatarColor} size="lg" />
 */
export function Avatar({
  name,
  src,
  color,
  size = "md",
  decorative = false,
  className,
  ...props
}: AvatarProps) {
  return (
    <AvatarPrimitive.Root
      data-slot="avatar"
      data-index-color={color ?? colorFromSeed(name)}
      aria-hidden={decorative || undefined}
      className={cn(
        "bg-ix text-ix-on relative inline-flex shrink-0 overflow-hidden rounded-full align-middle font-medium select-none",
        SIZES[size],
        className,
      )}
      {...props}
    >
      {src ? (
        <AvatarPrimitive.Image
          src={src}
          alt={decorative ? "" : name}
          className="size-full object-cover"
        />
      ) : null}
      <AvatarPrimitive.Fallback
        delayMs={src ? 300 : 0}
        className="grid size-full place-items-center leading-none"
        {...(decorative ? {} : { role: "img", "aria-label": name })}
      >
        <span aria-hidden>{initialsOf(name)}</span>
      </AvatarPrimitive.Fallback>
    </AvatarPrimitive.Root>
  );
}
