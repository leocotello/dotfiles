import Link from "next/link";
import { GitFork, Lock, PencilLine, Star } from "lucide-react";

import { IndexCover } from "@/components/index";
import { CreatorChip, FollowUserButton } from "@/components/social";
import { Badge, DataBadge } from "@/components/ui";
import { categoryName } from "@/lib/domain/categories";
import type { IndexDetail } from "@/lib/indices/types";
import { formatCount } from "@/lib/utils/format";

import { IndexActions, type ActionIndex, type ActionViewer } from "./index-actions";

/** Only what the client-side actions need, so the whole detail is not serialised twice. */
export function actionPropsOf(detail: IndexDetail): {
  index: ActionIndex;
  counts: { followers: number; likes: number };
  viewer: ActionViewer;
} {
  return {
    index: {
      id: detail.id,
      slug: detail.slug,
      name: detail.name,
      tagline: detail.tagline,
      visibility: detail.visibility,
      status: detail.status,
    },
    counts: { followers: detail.counts.followers, likes: detail.counts.likes },
    viewer: {
      isSignedIn: detail.viewer.isSignedIn,
      isOwner: detail.viewer.isOwner,
      following: detail.viewer.following,
      saved: detail.viewer.saved,
      liked: detail.viewer.liked,
    },
  };
}

export interface IndexHeaderProps {
  detail: IndexDetail;
  /** Whether the viewer follows the creator. */
  followingCreator: boolean;
}

/** Badges that tell a visitor what kind of index this is and what its figures are. */
function HeaderBadges({ detail }: { detail: IndexDetail }) {
  const has = (badge: IndexDetail["badges"][number]) => detail.badges.includes(badge);
  return (
    <div data-testid="index-badges" className="flex flex-wrap items-center gap-1.5">
      {has("draft") ? (
        <Badge variant="warning" icon={<PencilLine aria-hidden />}>
          Draft
        </Badge>
      ) : has("private") ? (
        <Badge variant="outline" icon={<Lock aria-hidden />}>
          Private
        </Badge>
      ) : null}
      {has("editor_pick") ? (
        <Badge variant="accent" icon={<Star aria-hidden />}>
          Editor&rsquo;s pick
        </Badge>
      ) : null}
      {has("example") ? <DataBadge kind="example" /> : null}
      {has("demo_data") ? <DataBadge kind="demo" /> : null}
      {has("backtest_only") ? <DataBadge kind="backtest" /> : null}
      {has("forked") ? (
        <Badge variant="neutral" icon={<GitFork aria-hidden />}>
          Duplicate
        </Badge>
      ) : null}
    </div>
  );
}

/**
 * The top of an index page: cover, name, tagline, creator, category, size, badges, attribution
 * and — from `lg` up — the actions. Phones get the actions in the sticky bar at the bottom.
 */
export function IndexHeader({ detail, followingCreator }: IndexHeaderProps) {
  const category = categoryName(detail.category);
  const count = detail.constituents.length;
  return (
    <header className="flex flex-col gap-5">
      <div className="flex items-start gap-4 lg:gap-5">
        <IndexCover icon={detail.icon} color={detail.color} size="lg" className="lg:hidden" />
        <IndexCover
          icon={detail.icon}
          color={detail.color}
          size="xl"
          className="hidden lg:inline-flex"
        />
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-ink-secondary">
            <Link
              href={`/explore/${detail.category}`}
              className="rounded-sm eyebrow focus-ring hover:text-ink"
            >
              {category}
            </Link>
            <span aria-hidden className="text-ink-tertiary">
              ·
            </span>
            <span>{`${formatCount(count)} ${count === 1 ? "company" : "companies"}`}</span>
          </p>
          <h1 className="display-md text-balance break-words text-ink lg:display-lg">
            {detail.name}
          </h1>
        </div>
      </div>

      {detail.tagline ? (
        <p className="max-w-3xl text-base text-pretty text-ink-secondary lg:text-lg">
          {detail.tagline}
        </p>
      ) : null}

      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <CreatorChip creator={detail.creator} prefix="by" size="md" />
        <FollowUserButton
          userId={detail.creator.id}
          following={followingCreator}
          displayName={detail.creator.displayName}
          signedIn={detail.viewer.isSignedIn}
          isSelf={detail.viewer.isOwner}
          size="sm"
        />
      </div>

      {detail.forkedFrom ? (
        <p className="flex flex-wrap items-center gap-1.5 text-sm text-ink-secondary">
          <GitFork aria-hidden className="size-4 shrink-0 text-ink-tertiary" />
          <span>
            Based on{" "}
            <Link href={`/i/${detail.forkedFrom.slug}`} className="link">
              {detail.forkedFrom.name}
            </Link>{" "}
            by{" "}
            <Link href={`/u/${detail.forkedFrom.creator.username}`} className="link">
              {`@${detail.forkedFrom.creator.username}`}
            </Link>
          </span>
        </p>
      ) : null}

      <HeaderBadges detail={detail} />

      <IndexActions {...actionPropsOf(detail)} layout="inline" className="hidden lg:flex" />
    </header>
  );
}
