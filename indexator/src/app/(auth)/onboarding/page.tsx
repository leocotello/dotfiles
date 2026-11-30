import { Suspense } from "react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";

import { AuthFormSkeleton } from "@/components/auth/auth-form-skeleton";
import { AuthHeading } from "@/components/auth/auth-heading";
import { OnboardingForm } from "@/components/auth/onboarding-form";
import { nextParam, withNext, type SearchParams } from "@/components/auth/search-params";
import { requireUser } from "@/lib/auth";

export const metadata: Metadata = {
  title: "Your interests",
  description: "Tell us what you are curious about and we will suggest indices to start with.",
  robots: { index: false },
};

async function OnboardingContent({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const params = await searchParams;
  const next = nextParam(params);
  // The session check compares expiry times with the clock, so it must run at request time.
  await connection();
  const user = await requireUser(withNext("/onboarding", next));
  if (user.onboardedAt) redirect(next);
  return <OnboardingForm initialInterests={user.interests} next={next} />;
}

export default function OnboardingPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return (
    <div className="flex flex-col gap-8">
      <AuthHeading
        title="What are you curious about?"
        description="Pick a few themes and we will suggest indices to start with. You can change them any time in your settings."
      />
      <Suspense fallback={<AuthFormSkeleton fields={0} chips={13} />}>
        <OnboardingContent searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
