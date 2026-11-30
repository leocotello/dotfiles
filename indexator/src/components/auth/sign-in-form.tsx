"use client";

import { useActionState, useState } from "react";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { signInAction } from "@/lib/auth/actions";
import { signInSchema } from "@/lib/auth/schemas";
import type { ActionResult } from "@/lib/auth/types";
import { LIMITS } from "@/lib/domain/validators";

import { FormAlert } from "./form-alert";
import { PasswordInput } from "./password-input";
import { useAuthForm } from "./use-auth-form";

export interface SignInFormProps {
  /** Safe same-origin path to continue to. */
  next: string;
  /** A message carried in the URL (e.g. a failed social sign-in), shown until the first attempt. */
  notice?: { tone: "error" | "info" | "success"; message: string } | null;
}

/** E-mail + password sign-in. Redirects to `next` on success (inside the server action). */
export function SignInForm({ next, notice }: SignInFormProps) {
  const [state, dispatch, pending] = useActionState<ActionResult | null, FormData>(
    signInAction,
    null,
  );
  const { errors, clearError, onSubmit, formError, attempt } = useAuthForm(state, dispatch, {
    schema: signInSchema,
  });
  const [email, setEmail] = useState("");

  return (
    <form action={dispatch} onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
      <input type="hidden" name="next" value={next} />
      {formError ? (
        <FormAlert key={attempt}>{formError}</FormAlert>
      ) : notice && state === null ? (
        <FormAlert tone={notice.tone}>{notice.message}</FormAlert>
      ) : null}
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
      <Field
        label="Password"
        error={errors.password}
        labelAction={
          <Link href="/forgot-password" className="link focus-ring rounded-sm">
            Forgot password?
          </Link>
        }
      >
        <PasswordInput
          name="password"
          autoComplete="current-password"
          maxLength={LIMITS.passwordMax}
          onChange={() => clearError("password")}
        />
      </Field>
      <Button type="submit" fullWidth loading={pending} className="mt-1">
        Sign in
      </Button>
    </form>
  );
}
