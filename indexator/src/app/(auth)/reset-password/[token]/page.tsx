import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { LinkIcon } from "lucide-react";

import { AuthFormSkeleton } from "@/components/auth/auth-form-skeleton";
import { AuthHeading } from "@/components/auth/auth-heading";
import { ResetPasswordForm } from "@/components/auth/reset-password-form";
import { Button } from "@/components/ui/button";
import { isPasswordResetTokenValid } from "@/lib/auth";

export const metadata: Metadata = {
  title: "Choose a new password",
  robots: { index: false, follow: false },
  // The token is in the URL: never send it to another site.
  referrer: "no-referrer",
};

async function ResetPasswordContent({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  await connection();
  const valid = await isPasswordResetTokenValid(token);

  if (!valid) {
    return (
      <div className="flex flex-col gap-6">
        <AuthHeading
          icon={<LinkIcon aria-hidden />}
          title="This link no longer works"
          description="Reset links can be used once and expire after an hour. Request a new one and we will email it to you."
        />
        <div className="flex flex-col gap-2">
          <Button asChild fullWidth>
            <Link href="/forgot-password">Request a new link</Link>
          </Button>
          <Button asChild variant="ghost" fullWidth>
            <Link href="/sign-in">Back to sign in</Link>
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-8">
      <AuthHeading
        title="Choose a new password"
        description="After saving, you will be signed in and other devices will be signed out."
      />
      <ResetPasswordForm token={token} />
    </div>
  );
}

export default function ResetPasswordPage({ params }: { params: Promise<{ token: string }> }) {
  return (
    <Suspense fallback={<AuthFormSkeleton fields={2} heading />}>
      <ResetPasswordContent params={params} />
    </Suspense>
  );
}
