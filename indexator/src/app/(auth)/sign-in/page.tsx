import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";

import { AuthFormSkeleton } from "@/components/auth/auth-form-skeleton";
import { AuthHeading } from "@/components/auth/auth-heading";
import { DemoSignIn } from "@/components/auth/demo-sign-in";
import { OAuthButtons } from "@/components/auth/oauth-buttons";
import {
  nextParam,
  signInNotice,
  withNext,
  type SearchParams,
} from "@/components/auth/search-params";
import { SignInForm } from "@/components/auth/sign-in-form";
import { getCurrentUser, getEnabledOAuthProviders, isDemoLoginEnabled } from "@/lib/auth";

export const metadata: Metadata = {
  title: "Sign in",
  description: "Sign in to Indexator to build, follow and share custom stock indices.",
};

async function SignInContent({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const params = await searchParams;
  // The session check compares expiry times with the clock, so it must run at request time.
  await connection();
  const user = await getCurrentUser();
  const next = nextParam(params);
  if (user) redirect(next);

  return (
    <div className="flex flex-col gap-6">
      <OAuthButtons providers={getEnabledOAuthProviders()} next={next} />
      <SignInForm next={next} notice={signInNotice(params)} />
      <p className="text-ink-secondary text-center text-sm">
        New to Indexator?{" "}
        <Link href={withNext("/sign-up", next)} className="link focus-ring rounded-sm font-medium">
          Create an account
        </Link>
      </p>
      {isDemoLoginEnabled() ? (
        <div className="border-line border-t pt-6">
          <DemoSignIn next={next} />
        </div>
      ) : null}
    </div>
  );
}

export default function SignInPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return (
    <div className="flex flex-col gap-8">
      <AuthHeading
        title="Welcome back"
        description="Sign in to follow, build and share your indices."
      />
      <Suspense fallback={<AuthFormSkeleton fields={2} />}>
        <SignInContent searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
