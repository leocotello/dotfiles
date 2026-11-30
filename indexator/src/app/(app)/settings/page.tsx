import type { Metadata } from "next";
import { Suspense } from "react";

import { PageContainer } from "@/components/layout";
import {
  SettingsNav,
  SettingsView,
  SettingsViewSkeleton,
} from "@/components/settings/settings-view";
import { PageHeader } from "@/components/ui";

export const metadata: Metadata = {
  title: "Settings",
  description:
    "Your Indexator profile, preferences, notifications, sign-in, plan and account settings.",
  robots: { index: false, follow: false },
};

export default function SettingsPage() {
  return (
    <PageContainer width="medium" className="gap-8 lg:gap-10">
      <PageHeader
        title="Settings"
        description="Your profile, preferences, notifications and account."
      />
      <div className="grid gap-6 lg:grid-cols-[12rem_minmax(0,1fr)] lg:gap-10">
        <SettingsNav />
        <Suspense fallback={<SettingsViewSkeleton />}>
          <SettingsView />
        </Suspense>
      </div>
    </PageContainer>
  );
}
