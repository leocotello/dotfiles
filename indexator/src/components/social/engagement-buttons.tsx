"use client";

import { Check, Heart, Plus, UserCheck, UserPlus } from "lucide-react";

import { Button } from "@/components/ui";
import {
  setIndexFollowAction,
  setIndexLikeAction,
  setUserFollowAction,
} from "@/lib/social/actions";
import { cn } from "@/lib/utils/cn";
import { formatCompactCount } from "@/lib/utils/format";

import { AuthPrompt } from "./auth-prompt";
import { useReaction } from "./use-reaction";

interface IndexReactionProps {
  indexId: string;
  /** Whether the viewer is signed in; see `useReaction`. */
  signedIn?: boolean;
  size?: "sm" | "md";
  className?: string;
}

export interface FollowIndexButtonProps extends IndexReactionProps {
  following: boolean;
  /** Current follower count; shown next to the label when `showCount`. */
  followersCount?: number;
  showCount?: boolean;
  /** Owners cannot follow their own index: the button renders nothing. */
  isOwner?: boolean;
  /**
   * Shows the short "Follow" / "Following" where space is tight and no creator Follow button sits
   * next to it (the phone action bar). The accessible name still says "index".
   */
  compact?: boolean;
}

/**
 * "Follow index" / "Following index" toggle. It says "index" because the creator's Follow button
 * often sits next to it. Renders nothing for the owner.
 */
export function FollowIndexButton({
  indexId,
  following,
  followersCount = 0,
  showCount = false,
  isOwner = false,
  compact = false,
  signedIn,
  size = "md",
  className,
}: FollowIndexButtonProps) {
  const reaction = useReaction({
    value: { active: following, count: followersCount },
    signedIn,
    send: async (active) => setIndexFollowAction({ indexId, active }),
  });
  if (isOwner) return null;
  const label = reaction.active ? "Following index" : "Follow index";
  return (
    <>
      <Button
        variant={reaction.active ? "secondary" : "primary"}
        size={size}
        aria-pressed={reaction.active}
        onClick={reaction.toggle}
        leadingIcon={reaction.active ? <Check aria-hidden /> : <Plus aria-hidden />}
        aria-label={compact ? label : undefined}
        className={className}
      >
        {compact ? label.replace(" index", "") : label}
        {showCount ? (
          <span className="text-current/70 tabular-nums">{formatCompactCount(reaction.count)}</span>
        ) : null}
      </Button>
      <AuthPrompt open={reaction.authOpen} onOpenChange={reaction.setAuthOpen} reason="follow" />
    </>
  );
}

export interface LikeButtonProps extends IndexReactionProps {
  liked: boolean;
  likesCount: number;
}

/** Heart toggle with the like count. */
export function LikeButton({
  indexId,
  liked,
  likesCount,
  signedIn,
  size = "md",
  className,
}: LikeButtonProps) {
  const reaction = useReaction({
    value: { active: liked, count: likesCount },
    signedIn,
    send: async (active) => setIndexLikeAction({ indexId, active }),
  });
  return (
    <>
      <Button
        variant="ghost"
        size={size}
        aria-pressed={reaction.active}
        onClick={reaction.toggle}
        className={cn("gap-1.5 px-3", reaction.active && "text-accent", className)}
        leadingIcon={
          <Heart aria-hidden className={cn(reaction.active && "fill-current")} strokeWidth={2} />
        }
      >
        <span className="sr-only">{reaction.active ? "Liked" : "Like"}</span>
        <span className="text-sm text-ink tabular-nums">{formatCompactCount(reaction.count)}</span>
      </Button>
      <AuthPrompt open={reaction.authOpen} onOpenChange={reaction.setAuthOpen} reason="like" />
    </>
  );
}

export interface FollowUserButtonProps {
  userId: string;
  following: boolean;
  /** For the accessible name: "Follow Marina Alves" / "Following Marina Alves". */
  displayName?: string;
  followersCount?: number;
  signedIn?: boolean;
  /** Nobody follows themselves: the button renders nothing. */
  isSelf?: boolean;
  size?: "sm" | "md";
  className?: string;
}

/** Follow / Following toggle for a person. Renders nothing on the viewer's own profile. */
export function FollowUserButton({
  userId,
  following,
  displayName,
  followersCount = 0,
  signedIn,
  isSelf = false,
  size = "md",
  className,
}: FollowUserButtonProps) {
  const reaction = useReaction({
    value: { active: following, count: followersCount },
    signedIn,
    send: async (active) => {
      const result = await setUserFollowAction({ userId, following: active });
      return result.ok
        ? { ok: true, active: result.following, count: result.followersCount }
        : result;
    },
  });
  if (isSelf) return null;
  return (
    <>
      <Button
        variant={reaction.active ? "secondary" : "outline"}
        size={size}
        aria-pressed={reaction.active}
        aria-label={
          displayName ? `${reaction.active ? "Following" : "Follow"} ${displayName}` : undefined
        }
        onClick={reaction.toggle}
        leadingIcon={reaction.active ? <UserCheck aria-hidden /> : <UserPlus aria-hidden />}
        className={className}
      >
        {reaction.active ? "Following" : "Follow"}
      </Button>
      <AuthPrompt
        open={reaction.authOpen}
        onOpenChange={reaction.setAuthOpen}
        reason="follow-user"
      />
    </>
  );
}
