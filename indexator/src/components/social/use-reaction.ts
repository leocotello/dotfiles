"use client";

import { startTransition, useOptimistic, useState, useTransition } from "react";

import { toast } from "@/components/ui";
import type { MutationResult } from "@/lib/social/types";

import { reachServer } from "./reach-server";

export interface ReactionValue {
  active: boolean;
  count: number;
}

export interface UseReactionOptions {
  /** From the server. When the props change (after `refresh()`), they become the new base. */
  value: ReactionValue;
  /**
   * `false` opens the sign-in prompt without calling the server; `true` updates optimistically;
   * `undefined` (unknown) calls the server and opens the prompt if it answers `unauthenticated`.
   */
  signedIn?: boolean;
  /** Sends the wanted state; must resolve to the authoritative value or a failure. */
  send: (active: boolean) => Promise<MutationResult<ReactionValue>>;
}

/**
 * Optimistic on/off state with a count, shared by the follow, like, save and follow-user
 * controls. A failure (including a request that never reached the server) rolls back and shows a
 * toast; `unauthenticated` opens the auth prompt.
 */
export function useReaction({ value, signedIn, send }: UseReactionOptions) {
  const [base, setBase] = useState(value);
  const [seen, setSeen] = useState(value);
  if (seen.active !== value.active || seen.count !== value.count) {
    setSeen(value);
    setBase(value);
  }
  const [optimistic, setOptimistic] = useOptimistic(base);
  const [pending, startPending] = useTransition();
  const [authOpen, setAuthOpen] = useState(false);

  function set(active: boolean) {
    if (signedIn === false) {
      setAuthOpen(true);
      return;
    }
    const from = optimistic;
    startPending(async () => {
      if (signedIn) {
        setOptimistic({
          active,
          count: Math.max(0, from.count + (active === from.active ? 0 : active ? 1 : -1)),
        });
      }
      const result = await reachServer(() => send(active));
      if (result.ok) {
        startTransition(() => setBase({ active: result.active, count: result.count }));
      } else if (result.code === "unauthenticated") {
        setAuthOpen(true);
      } else {
        toast.error(result.error);
      }
    });
  }

  return {
    active: optimistic.active,
    count: optimistic.count,
    pending,
    set,
    toggle: () => set(!optimistic.active),
    authOpen,
    setAuthOpen,
  };
}
