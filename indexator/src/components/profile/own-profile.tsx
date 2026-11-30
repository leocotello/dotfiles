import Link from "next/link";
import { redirect } from "next/navigation";

import { DemoSignIn } from "@/components/auth/demo-sign-in";
import { StatusScreen } from "@/components/layout";
import { Button, Skeleton } from "@/components/ui";
import { getCurrentUser, isDemoLoginEnabled } from "@/lib/auth";

const NEXT = "/profile";

/**
 * `/profile`: the signed-in person goes to their public profile; a guest (Profile is a primary
 * navigation tab) gets an invitation to sign in, sign up or try the demo account.
 */
export async function OwnProfile() {
  const user = await getCurrentUser();
  if (user) redirect(`/u/${encodeURIComponent(user.username)}`);

  return (
    <StatusScreen
      variant="inline"
      eyebrow="Profile"
      title="Your profile, your indices"
      body="Sign in to see your profile: the indices you publish, the ones you follow and the people who follow you."
      actions={
        <div className="flex w-full flex-col gap-6">
          <div className="flex flex-wrap items-center gap-2">
            <Button asChild>
              <Link href={`/sign-in?next=${encodeURIComponent(NEXT)}`}>Sign in</Link>
            </Button>
            <Button asChild variant="outline">
              <Link href={`/sign-up?next=${encodeURIComponent(NEXT)}`}>Create an account</Link>
            </Button>
          </div>
          {isDemoLoginEnabled() ? (
            <div className="max-w-sm">
              <DemoSignIn next={NEXT} />
            </div>
          ) : null}
        </div>
      }
    />
  );
}

export function OwnProfileSkeleton() {
  return (
    <div className="flex flex-col gap-6 px-gutter py-16 lg:py-24" aria-hidden>
      <Skeleton className="h-4 w-16" />
      <Skeleton className="h-12 w-80 max-w-full" />
      <Skeleton className="h-5 w-96 max-w-full" />
      <div className="flex gap-2">
        <Skeleton className="h-11 w-24 rounded-lg" />
        <Skeleton className="h-11 w-40 rounded-lg" />
      </div>
    </div>
  );
}
