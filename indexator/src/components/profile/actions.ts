"use server";

import { z } from "zod";

import { getViewer } from "@/lib/auth";
import { getUserIndices } from "@/lib/indices";
import type { IndexCardPage } from "@/lib/indices/types";
import { getProfile, listFollowers, listFollowing, listProfileFollowedIndices } from "@/lib/social";
import type { ProfileUserPage } from "@/lib/social/types";

const pageInput = z.strictObject({
  username: z.string().trim().min(1).max(64),
  cursor: z.string().min(1).max(200),
});

const peopleInput = pageInput.extend({ kind: z.enum(["followers", "following"]) });
const indicesInput = pageInput.extend({ kind: z.enum(["indices", "followed-indices"]) });

/**
 * The next page of a profile's followers / following ("Load more"). `null` when the profile is
 * unknown, private to this viewer, or the input is invalid. Access control is the library's.
 */
export async function loadProfilePeopleAction(input: unknown): Promise<ProfileUserPage | null> {
  const parsed = peopleInput.safeParse(input);
  if (!parsed.success) return null;
  const viewer = await getViewer();
  const profile = await getProfile(parsed.data.username, viewer);
  if (!profile || profile.isRestricted) return null;
  const list = parsed.data.kind === "followers" ? listFollowers : listFollowing;
  return list(profile.user.id, viewer, { cursor: parsed.data.cursor });
}

/** The next page of a profile's public indices or followed indices ("Load more"). */
export async function loadProfileIndicesAction(input: unknown): Promise<IndexCardPage | null> {
  const parsed = indicesInput.safeParse(input);
  if (!parsed.success) return null;
  const viewer = await getViewer();
  const profile = await getProfile(parsed.data.username, viewer);
  if (!profile || profile.isRestricted) return null;
  return parsed.data.kind === "indices"
    ? getUserIndices(profile.user.id, viewer, "published", { cursor: parsed.data.cursor })
    : listProfileFollowedIndices(profile.user.id, viewer, { cursor: parsed.data.cursor });
}
