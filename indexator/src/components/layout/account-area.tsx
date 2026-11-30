import Link from "next/link";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { getCurrentUser } from "@/lib/auth";
import { signOutAction } from "@/lib/auth/actions";

import { AccountMenu } from "./account-menu";

type Placement = "sidebar" | "topbar";

/**
 * The account corner of the shell. Reads the session, so it always renders inside a Suspense
 * boundary with `AccountAreaSkeleton` as the fallback:
 *
 *   <Suspense fallback={<AccountAreaSkeleton placement="sidebar" />}>
 *     <AccountArea placement="sidebar" />
 *   </Suspense>
 */
export async function AccountArea({ placement }: { placement: Placement }) {
  const user = await getCurrentUser();
  if (!user) return <SignedOutActions placement={placement} />;
  return (
    <AccountMenu
      variant={placement === "sidebar" ? "sidebar" : "compact"}
      signOutAction={signOutAction}
      user={{
        username: user.username,
        displayName: user.displayName,
        avatarColor: user.avatarColor,
        avatarUrl: user.avatarUrl,
      }}
    />
  );
}

export function SignedOutActions({ placement }: { placement: Placement }) {
  if (placement === "topbar") {
    return (
      <Button asChild variant="outline" size="sm">
        <Link href="/sign-in">Sign in</Link>
      </Button>
    );
  }
  return (
    <div className="flex flex-col gap-2">
      <Button asChild variant="outline" fullWidth>
        <Link href="/sign-up">Create account</Link>
      </Button>
      <Button asChild variant="ghost" fullWidth>
        <Link href="/sign-in">Sign in</Link>
      </Button>
    </div>
  );
}

/** Same footprint as either outcome of `AccountArea`, so nothing moves when the session resolves. */
export function AccountAreaSkeleton({ placement }: { placement: Placement }) {
  if (placement === "topbar") {
    return (
      <div role="status">
        <span className="sr-only">Loading account</span>
        <Skeleton className="size-10 rounded-full" />
      </div>
    );
  }
  return (
    <div role="status" className="flex items-center gap-3 p-2">
      <span className="sr-only">Loading account</span>
      <Skeleton className="size-8 rounded-full" />
      <div className="flex h-9 flex-1 flex-col justify-center gap-1.5">
        <Skeleton className="h-3.5 w-24" />
        <Skeleton className="h-3 w-16" />
      </div>
    </div>
  );
}
