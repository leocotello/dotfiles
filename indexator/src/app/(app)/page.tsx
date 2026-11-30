import { Suspense } from "react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";

import { BRAND_NAME, BRAND_TAGLINE } from "@/components/brand/brand-colors";
import { Dashboard } from "@/components/home/dashboard";
import { GuestLanding } from "@/components/home/guest-landing";
import { HomeSkeleton } from "@/components/home/home-skeleton";
import { getCurrentUser } from "@/lib/auth";
import { onboardingPath } from "@/lib/auth/redirect";

const TITLE = `${BRAND_NAME} — ${BRAND_TAGLINE}`;
const DESCRIPTION =
  "Build a basket of public companies around an idea, track it like an index and share it. Discover and follow thematic indices made by others.";

export async function generateMetadata(): Promise<Metadata> {
  return {
    title: { absolute: TITLE },
    description: DESCRIPTION,
    alternates: { canonical: "/" },
    openGraph: {
      type: "website",
      siteName: BRAND_NAME,
      url: "/",
      title: TITLE,
      description: DESCRIPTION,
      images: [{ url: "/og.png", width: 1200, height: 630, alt: TITLE }],
    },
    twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION },
  };
}

/**
 * Home: one route, two faces. Guests get the landing page; signed-in users their dashboard.
 * The shell is static; which face to show is decided from the session inside Suspense.
 */
export default function HomePage() {
  return (
    <Suspense fallback={<HomeSkeleton />}>
      <Home />
    </Suspense>
  );
}

async function Home() {
  // The session check compares expiry times with the clock, so it must run at request time.
  await connection();
  const user = await getCurrentUser();
  if (!user) return <GuestLanding />;
  // Same rule as the OAuth callback and sign-up: an account finishes onboarding first.
  if (!user.onboardedAt) redirect(onboardingPath("/"));
  return <Dashboard user={user} />;
}
