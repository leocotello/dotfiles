/** The sections of a public profile, as `?tab=` values. The first one is the default (no param). */
export const PROFILE_TABS = ["indices", "followed-indices", "followers", "following"] as const;

export type ProfileTab = (typeof PROFILE_TABS)[number];

export const PROFILE_TAB_LABELS: Record<ProfileTab, string> = {
  indices: "Indices",
  "followed-indices": "Followed indices",
  followers: "Followers",
  following: "Following",
};

/** Reads `?tab=`; anything unknown falls back to the indices tab. */
export function parseProfileTab(value: string | string[] | undefined): ProfileTab {
  const raw = Array.isArray(value) ? value[0] : value;
  return (PROFILE_TABS as readonly string[]).includes(raw ?? "") ? (raw as ProfileTab) : "indices";
}

/** `/u/<username>` for the default tab, `/u/<username>?tab=<tab>` otherwise. */
export function profileTabHref(username: string, tab: ProfileTab): string {
  const base = `/u/${encodeURIComponent(username)}`;
  return tab === "indices" ? base : `${base}?tab=${tab}`;
}
