"use client";

import { useActionState, useId, useRef, useState } from "react";

import { FormAlert } from "@/components/auth/form-alert";
import { PasswordChecklist } from "@/components/auth/password-checklist";
import { PasswordInput } from "@/components/auth/password-input";
import { useAuthForm } from "@/components/auth/use-auth-form";
import { Button, Field } from "@/components/ui";
import { changePasswordAction } from "@/lib/auth/actions";
import { changePasswordSchema } from "@/lib/auth/schemas";
import type { ActionResult } from "@/lib/auth/types";
import { LIMITS } from "@/lib/domain/validators";

/**
 * Change the password, or set a first one for an account that only signs in with Google / GitHub
 * (`hasPassword === false`: the action then needs no current password). Other devices are signed out.
 */
export function PasswordForm({ hasPassword }: { hasPassword: boolean }) {
  const formRef = useRef<HTMLFormElement>(null);
  const [newPassword, setNewPassword] = useState("");
  const [state, dispatch, pending] = useActionState<ActionResult | null, FormData>(
    async (previous, formData) => {
      const result = await changePasswordAction(previous, formData);
      if (result.ok) {
        formRef.current?.reset();
        setNewPassword("");
      }
      return result;
    },
    null,
  );
  const checklistId = useId();
  const { errors, clearError, onSubmit, formError, attempt } = useAuthForm(state, dispatch, {
    schema: changePasswordSchema,
  });

  return (
    <form
      ref={formRef}
      action={dispatch}
      onSubmit={onSubmit}
      noValidate
      className="flex flex-col gap-5"
    >
      <h3 className="heading-sm text-ink">{hasPassword ? "Change password" : "Set a password"}</h3>
      {!hasPassword ? (
        <p className="-mt-3 text-sm text-pretty text-ink-secondary">
          You sign in with a connected account. Add a password to also sign in with your email.
        </p>
      ) : null}
      {formError ? <FormAlert key={attempt}>{formError}</FormAlert> : null}
      {state?.ok ? (
        <FormAlert key={`ok-${attempt}`} tone="success">
          {hasPassword ? "Password changed." : "Password set."} Other devices were signed out.
        </FormAlert>
      ) : null}
      {hasPassword ? (
        <Field label="Current password" error={errors.currentPassword}>
          <PasswordInput
            name="currentPassword"
            autoComplete="current-password"
            maxLength={LIMITS.passwordMax}
            onChange={() => clearError("currentPassword")}
          />
        </Field>
      ) : null}
      <Field label="New password" error={errors.newPassword}>
        <PasswordInput
          name="newPassword"
          autoComplete="new-password"
          maxLength={LIMITS.passwordMax}
          aria-describedby={checklistId}
          value={newPassword}
          onChange={(event) => {
            setNewPassword(event.target.value);
            clearError("newPassword");
          }}
        />
      </Field>
      <PasswordChecklist id={checklistId} value={newPassword} className="-mt-2" />
      <Field label="Confirm new password" error={errors.confirmPassword}>
        <PasswordInput
          name="confirmPassword"
          autoComplete="new-password"
          maxLength={LIMITS.passwordMax}
          onChange={() => clearError("confirmPassword")}
        />
      </Field>
      <div className="flex justify-end">
        <Button type="submit" loading={pending}>
          {hasPassword ? "Change password" : "Set password"}
        </Button>
      </div>
    </form>
  );
}
