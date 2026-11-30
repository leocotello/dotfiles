"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, MailCheck } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { requestPasswordResetAction } from "@/lib/auth/actions";
import { requestPasswordResetSchema } from "@/lib/auth/schemas";
import type { ActionResult } from "@/lib/auth/types";
import { LIMITS } from "@/lib/domain/validators";

import { AuthHeading } from "./auth-heading";
import { FormAlert } from "./form-alert";
import { useAuthForm } from "./use-auth-form";

type ResetRequestResult = ActionResult<{ message: string }>;

/**
 * Asks for a reset link. Whatever the address, the answer is the same confirmation screen, so the
 * page never reveals whether an account exists.
 */
export function ForgotPasswordForm() {
  const [state, dispatch, pending] = useActionState<ResetRequestResult | null, FormData>(
    requestPasswordResetAction,
    null,
  );
  const { errors, clearError, onSubmit, formError, attempt } = useAuthForm(state, dispatch, {
    schema: requestPasswordResetSchema,
  });
  const [email, setEmail] = useState("");
  const [dismissed, setDismissed] = useState<ResetRequestResult | null>(null);
  const confirmed = state?.ok && state !== dismissed ? state : null;
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    // The form is replaced by the confirmation; move focus so the change is announced.
    if (confirmed) headingRef.current?.focus();
  }, [confirmed]);

  if (confirmed) {
    return (
      <div className="flex flex-col gap-6">
        <AuthHeading
          icon={<MailCheck aria-hidden />}
          title="Check your email"
          description={confirmed.message}
          headingRef={headingRef}
        />
        <p className="text-ink-tertiary text-sm text-pretty">
          Nothing after a few minutes? Check your spam folder, or make sure you used the address you
          signed up with.
        </p>
        <div className="flex flex-col gap-2">
          <Button asChild fullWidth>
            <Link href="/sign-in">Back to sign in</Link>
          </Button>
          <Button variant="ghost" fullWidth onClick={() => setDismissed(confirmed)}>
            Use a different email
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-8">
      <AuthHeading
        title="Reset your password"
        description="Enter the email you signed up with and we will send you a link to choose a new password."
      />
      <form action={dispatch} onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
        {formError ? <FormAlert key={attempt}>{formError}</FormAlert> : null}
        <Field label="Email" error={errors.email}>
          <Input
            name="email"
            type="email"
            inputMode="email"
            autoComplete="email"
            autoCapitalize="none"
            spellCheck={false}
            maxLength={LIMITS.emailMax}
            value={email}
            onChange={(event) => {
              setEmail(event.target.value);
              clearError("email");
            }}
          />
        </Field>
        <Button type="submit" fullWidth loading={pending}>
          Send reset link
        </Button>
      </form>
      <Link
        href="/sign-in"
        className="focus-ring text-ink-secondary hover:text-ink duration-fast inline-flex w-fit items-center gap-1.5 rounded-md text-sm font-medium transition-colors"
      >
        <ArrowLeft aria-hidden className="size-4" />
        Back to sign in
      </Link>
    </div>
  );
}
