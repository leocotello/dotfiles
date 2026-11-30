import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Compass, LayoutGrid, Lock, Plus, Star, Users } from "lucide-react";

import { IndexGridSkeleton } from "@/components/index";
import { PageSection } from "@/components/layout";
import {
  Button,
  Disclaimer,
  EmptyState,
  LinkTabs,
  Skeleton,
  VisuallyHidden,
} from "@/components/ui";
import { getViewer } from "@/lib/auth";
import { getUserIndices } from "@/lib/indices";
import { getProfile, listFollowers, listFollowing, listProfileFollowedIndices } from "@/lib/social";
import type { Profile } from "@/lib/social/types";

import { PagedIndices, PagedPeople } from "./paged-lists";
import { ProfileHeader, ProfileHeaderSkeleton } from "./profile-header";
import {
  parseProfileTab,
  PROFILE_TAB_LABELS,
  PROFILE_TABS,
  profileTabHref,
  type ProfileTab,
} from "./tabs";

export interface ProfileViewProps {
  params: Promise<{ username: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** `/u/[username]`: header, then the tabbed lists (or the private-profile notice). */
export async function ProfileView({ params, searchParams }: ProfileViewProps) {
  const [{ username }, query, viewer] = await Promise.all([params, searchParams, getViewer()]);
  const profile = await getProfile(decodeURIComponent(username), viewer);
  if (!profile) notFound();
  const tab = parseProfileTab(query.tab);
  const signedIn = viewer !== null;

  return (
    <>
      <ProfileHeader profile={profile} signedIn={signedIn} />
      {profile.isRestricted ? (
        <PrivateProfileNotice profile={profile} signedIn={signedIn} />
      ) : (
        <PageSection aria-labelledby="profile-section-heading">
          <LinkTabs
            aria-label="Profile sections"
            param="tab"
            tabs={PROFILE_TABS.map((id) => ({
              href: profileTabHref(profile.user.username, id),
              label: PROFILE_TAB_LABELS[id],
              count: tabCount(profile, id),
            }))}
          />
          <h2 id="profile-section-heading">
            <VisuallyHidden>{PROFILE_TAB_LABELS[tab]}</VisuallyHidden>
          </h2>
          <Suspense key={tab} fallback={<TabSkeleton tab={tab} />}>
            <ProfileTabContent profile={profile} tab={tab} signedIn={signedIn} />
          </Suspense>
        </PageSection>
      )}
    </>
  );
}

function tabCount(profile: Profile, tab: ProfileTab): number | undefined {
  if (!profile.counts) return undefined;
  if (tab === "indices") return profile.counts.publicIndices;
  if (tab === "followers") return profile.counts.followers;
  if (tab === "following") return profile.counts.following;
  return undefined;
}

function PrivateProfileNotice({ profile, signedIn }: { profile: Profile; signedIn: boolean }) {
  return (
    <EmptyState
      framed
      icon={<Lock aria-hidden />}
      title="This profile is private"
      body={
        signedIn
          ? `${profile.user.displayName} keeps their indices, followers and activity to themselves. Any public index they publish can still be found on Explore.`
          : `${profile.user.displayName} keeps their indices, followers and activity to themselves. Public indices from every creator are on Explore.`
      }
      action={
        <Button asChild variant="outline" leadingIcon={<Compass aria-hidden />}>
          <Link href="/explore">Explore indices</Link>
        </Button>
      }
    />
  );
}

async function ProfileTabContent({
  profile,
  tab,
  signedIn,
}: {
  profile: Profile;
  tab: ProfileTab;
  signedIn: boolean;
}) {
  const viewer = await getViewer();
  const { user, isSelf } = profile;
  const name = user.displayName;

  if (tab === "followers" || tab === "following") {
    const page =
      tab === "followers"
        ? await listFollowers(user.id, viewer)
        : await listFollowing(user.id, viewer);
    if (!page) return <PrivateProfileNotice profile={profile} signedIn={signedIn} />;
    if (page.items.length === 0) {
      return tab === "followers" ? (
        <EmptyState
          framed
          icon={<Users aria-hidden />}
          title="No followers yet"
          body={
            isSelf
              ? "Share your profile link or publish an index so people can find you."
              : `Be the first to follow ${name}.`
          }
          action={
            isSelf ? (
              <Button asChild variant="outline" leadingIcon={<Plus aria-hidden />}>
                <Link href="/create">Create an index</Link>
              </Button>
            ) : undefined
          }
        />
      ) : (
        <EmptyState
          framed
          icon={<Users aria-hidden />}
          title={
            isSelf ? "You are not following anyone yet" : `${name} is not following anyone yet`
          }
          body={
            isSelf
              ? "Follow creators whose ideas you like; their new indices will show up for you."
              : undefined
          }
          action={
            isSelf ? (
              <Button asChild variant="outline" leadingIcon={<Compass aria-hidden />}>
                <Link href="/explore">Find creators on Explore</Link>
              </Button>
            ) : undefined
          }
        />
      );
    }
    return <PagedPeople username={user.username} kind={tab} first={page} signedIn={signedIn} />;
  }

  const page =
    tab === "indices"
      ? await getUserIndices(user.id, viewer, "published")
      : await listProfileFollowedIndices(user.id, viewer);
  if (!page) return <PrivateProfileNotice profile={profile} signedIn={signedIn} />;
  if (page.items.length === 0) {
    return tab === "indices" ? (
      <EmptyState
        framed
        icon={<LayoutGrid aria-hidden />}
        title={isSelf ? "You have no public indices yet" : `${name} has no public indices yet`}
        body={
          isSelf
            ? "Indices you publish publicly appear here. Private indices and drafts stay in your library."
            : "Their published public indices will appear here."
        }
        action={
          isSelf ? (
            <Button asChild leadingIcon={<Plus aria-hidden />}>
              <Link href="/create">Create an index</Link>
            </Button>
          ) : (
            <Button asChild variant="outline" leadingIcon={<Compass aria-hidden />}>
              <Link href="/explore">Explore indices</Link>
            </Button>
          )
        }
      />
    ) : (
      <EmptyState
        framed
        icon={<Star aria-hidden />}
        title={
          isSelf ? "You are not following any indices yet" : `${name} follows no public indices yet`
        }
        body={isSelf ? "Follow indices to keep track of them here and in your library." : undefined}
        action={
          <Button asChild variant="outline" leadingIcon={<Compass aria-hidden />}>
            <Link href="/explore">Explore indices</Link>
          </Button>
        }
      />
    );
  }
  return (
    <div className="flex flex-col gap-6">
      <PagedIndices username={user.username} kind={tab} first={page} signedIn={signedIn} />
      <Disclaimer preset="standing" withLink />
    </div>
  );
}

function TabSkeleton({ tab }: { tab: ProfileTab }) {
  if (tab === "followers" || tab === "following") {
    return (
      <ul className="flex flex-col divide-y divide-line" aria-hidden>
        {Array.from({ length: 5 }, (_, i) => (
          <li key={i} className="flex items-center gap-3 py-3">
            <Skeleton className="size-10 shrink-0 rounded-full" />
            <div className="flex flex-1 flex-col gap-1.5">
              <Skeleton className="h-4 w-40 max-w-full" />
              <Skeleton className="h-3.5 w-24" />
            </div>
            <Skeleton className="h-9 w-24 rounded-lg" />
          </li>
        ))}
      </ul>
    );
  }
  return <IndexGridSkeleton count={6} />;
}

/** The whole profile page while the session and profile load. */
export function ProfileViewSkeleton() {
  return (
    <>
      <ProfileHeaderSkeleton />
      <div className="flex flex-col gap-5" aria-hidden>
        <Skeleton className="h-11 w-full max-w-lg" />
        <IndexGridSkeleton count={6} />
      </div>
    </>
  );
}
