"use client";

import { useRef } from "react";
import Link from "next/link";
import { ChevronsUpDown, CircleUser, LogOut, Settings } from "lucide-react";

import { Avatar } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils/cn";

export interface AccountMenuUser {
  username: string;
  displayName: string;
  avatarColor: string;
  avatarUrl: string | null;
}

export interface AccountMenuProps {
  user: AccountMenuUser;
  /** The sign-out Server Action; submitted through a form so it also works before hydration finishes. */
  signOutAction: () => Promise<void>;
  /** `sidebar` shows avatar, name and handle; `compact` is the avatar alone (mobile top bar). */
  variant: "sidebar" | "compact";
}

/** The signed-in account control: Profile, Settings, Sign out. */
export function AccountMenu({ user, signOutAction, variant }: AccountMenuProps) {
  const signOutForm = useRef<HTMLFormElement>(null);
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          aria-label={variant === "compact" ? `Account menu for ${user.displayName}` : undefined}
          className={cn(
            "focus-ring transition-colors duration-fast",
            variant === "sidebar"
              ? "group flex w-full items-center gap-3 rounded-lg p-2 text-left hover:bg-fill data-[state=open]:bg-fill"
              : "hit-area grid size-10 place-items-center rounded-full",
          )}
        >
          <Avatar
            name={user.displayName}
            src={user.avatarUrl}
            color={user.avatarColor}
            size={variant === "sidebar" ? "md" : "lg"}
            decorative
          />
          {variant === "sidebar" ? (
            <>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-sm font-medium text-ink">{user.displayName}</span>
                <span className="truncate text-xs text-ink-tertiary group-hover:text-ink-secondary group-data-[state=open]:text-ink-secondary">
                  @{user.username}
                </span>
              </span>
              <ChevronsUpDown aria-hidden className="size-4 shrink-0 text-ink-tertiary" />
            </>
          ) : null}
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align={variant === "sidebar" ? "start" : "end"}
          side={variant === "sidebar" ? "top" : "bottom"}
          className={variant === "sidebar" ? "w-(--radix-dropdown-menu-trigger-width)" : "w-56"}
        >
          {variant === "compact" ? (
            <>
              <div className="flex flex-col px-2.5 py-2">
                <span className="truncate text-sm font-medium text-ink">{user.displayName}</span>
                <span className="truncate text-xs text-ink-tertiary">@{user.username}</span>
              </div>
              <DropdownMenuSeparator />
            </>
          ) : null}
          <DropdownMenuItem asChild>
            <Link href="/profile">
              <CircleUser aria-hidden />
              Profile
            </Link>
          </DropdownMenuItem>
          <DropdownMenuItem asChild>
            <Link href="/settings">
              <Settings aria-hidden />
              Settings
            </Link>
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => signOutForm.current?.requestSubmit()}>
            <LogOut aria-hidden />
            Sign out
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <form ref={signOutForm} action={signOutAction} hidden />
    </>
  );
}
