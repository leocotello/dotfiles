import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";

import { AuthFormSkeleton } from "@/components/auth/auth-form-skeleton";
import { AuthHeading } from "@/components/auth/auth-heading";
import { OAuthButtons } from "@/components/auth/oauth-buttons";
import { nextParam, withNext, type SearchParams } from "@/components/auth/search-params";
import { SignUpForm } from "@/components/auth/sign-up-form";
import { getCurrentUser, getEnabledOAuthProviders } from "@/lib/auth";

export const metadata: Metadata = {
  title: "Create your account",
  description:
    "Join Indexator: build a stock index around any idea, track how it performs and share it.",
};

async function SignUpContent({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const params = await searchParams;
  // The session check compares expiry times with the clock, so it must run at request time.
  await connection();
  const user = await getCurrentUser();
  const next = nextParam(params);
  if (user) redirect(next);

  return (
    <div className="flex flex-col gap-6">
      <OAuthButtons providers={getEnabledOAuthProviders()} next={next} />
      <SignUpForm next={next} />
      <p className="text-ink-secondary text-center text-sm">
        Already have an account?{" "}
        <Link href={withNext("/sign-in", next)} className="link focus-ring rounded-sm font-medium">
          Sign in
        </Link>
      </p>
    </div>
  );
}

export default function SignUpPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return (
    <div className="flex flex-col gap-8">
      <AuthHeading
        title="Create your account"
        description="Build indices around your ideas, follow creators and share what you find."
      />
      <Suspense fallback={<AuthFormSkeleton fields={4} />}>
        <SignUpContent searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
