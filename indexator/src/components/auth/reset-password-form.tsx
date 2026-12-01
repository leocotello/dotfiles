"use client";

import { useActionState, useId, useState } from "react";
import Link from "next/link";
import { Check } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { resetPasswordAction } from "@/lib/auth/actions";
import { resetPasswordSchema } from "@/lib/auth/schemas";
import type { ActionResult } from "@/lib/auth/types";
import { LIMITS } from "@/lib/domain/validators";

import { FormAlert } from "./form-alert";
import { PasswordChecklist } from "./password-checklist";
import { PasswordInput } from "./password-input";
import { useAuthForm } from "./use-auth-form";

/**
 * Choose a new password after opening a reset link. The link's token travels in an httpOnly
 * cookie, so the form carries no secret. The action signs in and continues on success.
 */
export function ResetPasswordForm() {
  const [state, dispatch, pending] = useActionState<ActionResult | null, FormData>(
    resetPasswordAction,
    null,
  );
  const { errors, clearError, onSubmit, formError, attempt } = useAuthForm(state, dispatch, {
    schema: resetPasswordSchema,
  });
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const checklistId = useId();
  const matches = confirm.length > 0 && confirm === password;
  // A server error without field errors means the link itself stopped working.
  const linkFailed = Boolean(formError && !(state && !state.ok && state.fieldErrors));

  return (
    <form action={dispatch} onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
      {formError ? (
        <FormAlert key={attempt}>
          {formError}
          {linkFailed ? (
            <Link href="/forgot-password" className="mt-1 block w-fit link rounded-sm focus-ring">
              Get a new reset link
            </Link>
          ) : null}
        </FormAlert>
      ) : null}
      <Field label="New password" error={errors.password}>
        <PasswordInput
          name="password"
          autoComplete="new-password"
          maxLength={LIMITS.passwordMax}
          aria-describedby={checklistId}
          value={password}
          onChange={(event) => {
            setPassword(event.target.value);
            clearError("password");
          }}
        />
      </Field>
      <PasswordChecklist id={checklistId} value={password} className="-mt-2" />
      <Field
        label="Confirm new password"
        error={errors.confirmPassword}
        hint={
          <span aria-live="polite">
            {matches ? (
              <span className="inline-flex items-center gap-1.5 font-medium text-gain">
                <Check aria-hidden className="size-4" strokeWidth={2.5} />
                Passwords match
              </span>
            ) : (
              "Type it once more to be sure."
            )}
          </span>
        }
      >
        <PasswordInput
          name="confirmPassword"
          autoComplete="new-password"
          maxLength={LIMITS.passwordMax}
          value={confirm}
          onChange={(event) => {
            setConfirm(event.target.value);
            clearError("confirmPassword");
          }}
        />
      </Field>
      <Button type="submit" fullWidth loading={pending} className="mt-1">
        Save new password
      </Button>
    </form>
  );
}
