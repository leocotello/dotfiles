import type { Metadata } from "next";
import { Suspense } from "react";

import { OwnProfile, OwnProfileSkeleton } from "@/components/profile/own-profile";

export const metadata: Metadata = {
  title: "Profile",
  description: "Your Indexator profile: the indices you publish and follow, and your followers.",
  robots: { index: false, follow: false },
};

export default function ProfilePage() {
  return (
    <Suspense fallback={<OwnProfileSkeleton />}>
      <OwnProfile />
    </Suspense>
  );
}
