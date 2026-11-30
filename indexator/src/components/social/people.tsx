import Link from "next/link";
import { BadgeCheck } from "lucide-react";

import { Avatar, Badge, Card } from "@/components/ui";
import type { UserSummary } from "@/lib/social/types";
import { cn } from "@/lib/utils/cn";
import { formatCompactCount } from "@/lib/utils/format";

import { FollowUserButton } from "./engagement-buttons";

/** The official-account tick or the "Sample" tag, after a person's name. */
export function CreatorMarker({
  user,
  size = "sm",
}: {
  user: Pick<UserSummary, "isEditorial" | "isSample">;
  size?: "sm" | "md";
}) {
  if (user.isEditorial) {
    return (
      <span
        className="inline-flex shrink-0 items-center text-accent-ink"
        title="Official Indexator account"
      >
        <BadgeCheck aria-hidden className={size === "sm" ? "size-3.5" : "size-4"} />
        <span className="sr-only">Official Indexator account</span>
      </span>
    );
  }
  if (user.isSample) {
    return (
      <Badge variant="outline" size="sm" className="shrink-0" title="A fictional sample profile">
        Sample
      </Badge>
    );
  }
  return null;
}

export interface CreatorChipProps {
  creator: UserSummary;
  size?: "xs" | "sm" | "md";
  /** Text before the name, e.g. "by". */
  prefix?: string;
  className?: string;
}

const CHIP_AVATAR = { xs: "xs", sm: "sm", md: "md" } as const;
const CHIP_TEXT = { xs: "text-xs", sm: "text-sm", md: "text-base" } as const;

/**
 * Avatar + display name (+ editorial tick or sample tag) linking to `/u/<username>`. On a
 * clickable card give it `className="relative z-10"` so it sits above the card's link.
 */
export function CreatorChip({ creator, size = "sm", prefix, className }: CreatorChipProps) {
  return (
    <Link
      href={`/u/${creator.username}`}
      className={cn(
        "hit-area inline-flex max-w-full min-w-0 items-center gap-1.5 rounded-sm text-ink-secondary focus-ring hover:text-ink",
        CHIP_TEXT[size],
        className,
      )}
    >
      <Avatar
        name={creator.displayName}
        src={creator.avatarUrl}
        color={creator.avatarColor}
        size={CHIP_AVATAR[size]}
        decorative
      />
      <span className="min-w-0 truncate">
        {prefix ? <span className="text-ink-tertiary">{prefix} </span> : null}
        {creator.displayName}
      </span>
      <CreatorMarker user={creator} />
    </Link>
  );
}

export interface PersonData extends UserSummary {
  bio?: string | null;
  isFollowing?: boolean;
  isSelf?: boolean;
  followersCount?: number | null;
}

export interface PersonProps {
  user: PersonData;
  /** Whether the viewer is signed in (controls the follow button). */
  signedIn?: boolean;
  className?: string;
}

/** A person as a card: avatar, name, @username, bio and a follow button. */
export function UserCard({ user, signedIn, className }: PersonProps) {
  return (
    <Card interactive padding="md" className={cn("flex flex-col gap-4", className)}>
      <div className="flex items-start gap-3">
        <Avatar
          name={user.displayName}
          src={user.avatarUrl}
          color={user.avatarColor}
          size="lg"
          decorative
        />
        <div className="min-w-0 flex-1">
          <p className="flex min-w-0 items-center gap-1.5 text-base font-medium text-ink">
            <Link
              href={`/u/${user.username}`}
              data-slot="card-link"
              className="min-w-0 truncate outline-none after:absolute after:inset-0 after:rounded-xl"
            >
              {user.displayName}
            </Link>
            <CreatorMarker user={user} />
          </p>
          <p className="truncate text-sm text-ink-tertiary">@{user.username}</p>
        </div>
      </div>
      {user.bio ? (
        <p className="line-clamp-2 text-sm text-pretty text-ink-secondary">{user.bio}</p>
      ) : null}
      <div className="mt-auto flex items-center justify-between gap-3">
        <span className="text-sm text-ink-tertiary">
          {typeof user.followersCount === "number"
            ? `${formatCompactCount(user.followersCount)} ${user.followersCount === 1 ? "follower" : "followers"}`
            : null}
        </span>
        <FollowUserButton
          userId={user.id}
          following={user.isFollowing ?? false}
          followersCount={user.followersCount ?? 0}
          displayName={user.displayName}
          isSelf={user.isSelf}
          signedIn={signedIn}
          size="sm"
          className="relative z-10"
        />
      </div>
    </Card>
  );
}

/** A person as a dense row for follower lists and search results. */
export function UserListItem({ user, signedIn, className }: PersonProps) {
  return (
    <div className={cn("relative flex items-center gap-3 py-3", className)}>
      <Avatar
        name={user.displayName}
        src={user.avatarUrl}
        color={user.avatarColor}
        size="md"
        decorative
      />
      <div className="min-w-0 flex-1">
        <p className="flex min-w-0 items-center gap-1.5 text-base font-medium text-ink">
          <Link
            href={`/u/${user.username}`}
            className="min-w-0 truncate rounded-xs focus-ring after:absolute after:inset-0"
          >
            {user.displayName}
          </Link>
          <CreatorMarker user={user} />
        </p>
        <p className="truncate text-sm text-ink-tertiary">
          @{user.username}
          {user.bio ? ` · ${user.bio}` : ""}
        </p>
      </div>
      <FollowUserButton
        userId={user.id}
        following={user.isFollowing ?? false}
        displayName={user.displayName}
        isSelf={user.isSelf}
        signedIn={signedIn}
        size="sm"
        className="relative z-10 shrink-0"
      />
    </div>
  );
}
