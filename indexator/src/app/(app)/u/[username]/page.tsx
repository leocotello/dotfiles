import type { Metadata } from "next";
import { Suspense } from "react";

import { PageContainer } from "@/components/layout";
import { ProfileView, ProfileViewSkeleton } from "@/components/profile/profile-view";
import { getViewer } from "@/lib/auth";
import { getProfile } from "@/lib/social";

interface Props {
  params: Promise<{ username: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { username } = await params;
  const profile = await getProfile(decodeURIComponent(username), await getViewer());
  if (!profile) return { title: "Profile not found", robots: { index: false, follow: false } };

  const { user } = profile;
  const path = `/u/${user.username}`;
  const title = `${user.displayName} (@${user.username})`;
  if (user.isPrivate) {
    return {
      title,
      description: `${user.displayName} keeps their Indexator profile private.`,
      robots: { index: false, follow: false },
      alternates: { canonical: path },
    };
  }
  const description =
    user.bio ?? `Thematic stock indices built and followed by ${user.displayName} on Indexator.`;
  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: { type: "profile", url: path, title, description, username: user.username },
    twitter: { card: "summary", title, description },
  };
}

export default function UserProfilePage({ params, searchParams }: Props) {
  return (
    <PageContainer className="gap-8 lg:gap-10">
      <Suspense fallback={<ProfileViewSkeleton />}>
        <ProfileView params={params} searchParams={searchParams} />
      </Suspense>
    </PageContainer>
  );
}
