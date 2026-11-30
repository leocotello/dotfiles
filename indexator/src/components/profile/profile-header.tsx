import Link from "next/link";
import { Lock, Settings } from "lucide-react";

import { CreatorMarker, FollowUserButton } from "@/components/social";
import { Avatar, Badge, Button, Skeleton, SkeletonText } from "@/components/ui";
import type { Profile } from "@/lib/social/types";
import { formatCount, formatDate } from "@/lib/utils/format";

import { ShareProfileButton } from "./share-profile-button";
import { profileTabHref, type ProfileTab } from "./tabs";

function CountLink({
  username,
  tab,
  value,
  singular,
  plural,
}: {
  username: string;
  tab: ProfileTab;
  value: number;
  singular: string;
  plural: string;
}) {
  return (
    <Link
      href={profileTabHref(username, tab)}
      scroll={false}
      className="hit-area rounded-sm text-sm text-ink-secondary focus-ring hover:text-ink"
    >
      <span className="font-mono font-semibold text-ink tabular-nums">{formatCount(value)}</span>{" "}
      {value === 1 ? singular : plural}
    </Link>
  );
}

/**
 * Avatar, names, markers, bio, counts and the follow / edit / share actions. For a private profile
 * seen by someone else (`isRestricted`) only the minimal header is shown, as the library returns it.
 */
export function ProfileHeader({ profile, signedIn }: { profile: Profile; signedIn: boolean }) {
  const { user, counts } = profile;
  return (
    <header className="flex flex-col gap-5" aria-labelledby="profile-name">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:gap-6">
        <Avatar
          name={user.displayName}
          src={user.avatarUrl}
          color={user.avatarColor}
          size="2xl"
          decorative
        />
        <div className="flex min-w-0 flex-1 flex-col gap-3">
          <div className="flex min-w-0 flex-col gap-1">
            <h1
              id="profile-name"
              className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 display-md text-balance break-words text-ink lg:display-lg"
            >
              <span className="min-w-0">{user.displayName}</span>
              <CreatorMarker user={user} size="md" />
            </h1>
            <p className="flex flex-wrap items-center gap-2 text-base text-ink-tertiary">
              <span className="min-w-0 break-all">@{user.username}</span>
              {user.isPrivate ? (
                <Badge variant="outline" size="sm" icon={<Lock aria-hidden />}>
                  Private profile
                </Badge>
              ) : null}
            </p>
          </div>
          {user.bio ? (
            <p className="max-w-2xl text-base text-pretty whitespace-pre-line text-ink-secondary">
              {user.bio}
            </p>
          ) : null}
          {counts ? (
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
              <CountLink
                username={user.username}
                tab="followers"
                value={counts.followers}
                singular="follower"
                plural="followers"
              />
              <CountLink
                username={user.username}
                tab="following"
                value={counts.following}
                singular="following"
                plural="following"
              />
              <CountLink
                username={user.username}
                tab="indices"
                value={counts.publicIndices}
                singular="public index"
                plural="public indices"
              />
            </div>
          ) : null}
          {user.joinedAt ? (
            <p className="text-sm text-ink-tertiary">Joined {formatDate(user.joinedAt, "long")}</p>
          ) : null}
          <div className="flex flex-wrap items-center gap-2 pt-1">
            {profile.isSelf ? (
              <Button asChild variant="secondary" leadingIcon={<Settings aria-hidden />}>
                <Link href="/settings">Edit profile</Link>
              </Button>
            ) : (
              <FollowUserButton
                userId={user.id}
                following={profile.isFollowing}
                followersCount={counts?.followers ?? 0}
                displayName={user.displayName}
                signedIn={signedIn}
              />
            )}
            {profile.isRestricted ? null : <ShareProfileButton username={user.username} />}
          </div>
        </div>
      </div>
    </header>
  );
}

export function ProfileHeaderSkeleton() {
  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:gap-6" aria-hidden>
      <Skeleton className="size-20 shrink-0 rounded-full" />
      <div className="flex flex-1 flex-col gap-3">
        <Skeleton className="h-9 w-56 max-w-full" />
        <Skeleton className="h-5 w-32" />
        <SkeletonText lines={2} className="max-w-xl" />
        <Skeleton className="h-5 w-72 max-w-full" />
        <div className="flex gap-2 pt-1">
          <Skeleton className="h-11 w-28 rounded-lg" />
          <Skeleton className="h-11 w-40 rounded-lg" />
        </div>
      </div>
    </div>
  );
}
