"use client";

import { useActionState, useState } from "react";
import { Trash2 } from "lucide-react";

import { FormAlert } from "@/components/auth/form-alert";
import { PasswordInput } from "@/components/auth/password-input";
import {
  Button,
  Field,
  Input,
  ResponsiveDialog,
  ResponsiveDialogBody,
  ResponsiveDialogClose,
  ResponsiveDialogContent,
  ResponsiveDialogDescription,
  ResponsiveDialogFooter,
  ResponsiveDialogHeader,
  ResponsiveDialogTitle,
  ResponsiveDialogTrigger,
} from "@/components/ui";
import { deleteAccountAction } from "@/lib/auth/actions";
import type { ActionResult } from "@/lib/auth/types";
import { LIMITS } from "@/lib/domain/validators";

/**
 * Settings → Danger zone. The person types their username to confirm (and their password when the
 * account has one); the action deletes the account, signs out and redirects home.
 */
export function DeleteAccount({
  username,
  hasPassword,
}: {
  username: string;
  hasPassword: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [state, dispatch, pending] = useActionState<ActionResult | null, FormData>(
    deleteAccountAction,
    null,
  );
  const fieldErrors = state && !state.ok ? (state.fieldErrors ?? {}) : {};
  const formError = state && !state.ok && !state.fieldErrors ? state.error : null;
  const confirmed = typed.trim().toLowerCase() === username;

  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setTyped("");
      }}
    >
      <ResponsiveDialogTrigger asChild>
        <Button variant="danger" leadingIcon={<Trash2 aria-hidden />} className="self-start">
          Delete account
        </Button>
      </ResponsiveDialogTrigger>
      <ResponsiveDialogContent>
        <form action={dispatch} className="flex flex-col">
          <ResponsiveDialogHeader>
            <ResponsiveDialogTitle>Delete your account?</ResponsiveDialogTitle>
            <ResponsiveDialogDescription>
              This permanently deletes your profile, your indices (public, private and drafts),
              collections, comments, follows and notifications. It cannot be undone.
            </ResponsiveDialogDescription>
          </ResponsiveDialogHeader>
          <ResponsiveDialogBody className="flex flex-col gap-4">
            {formError ? <FormAlert>{formError}</FormAlert> : null}
            <Field
              label={`Type your username (${username}) to confirm`}
              error={fieldErrors.confirmation}
            >
              <Input
                name="confirmation"
                autoComplete="off"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                maxLength={LIMITS.usernameMax + 1}
                value={typed}
                onChange={(event) => setTyped(event.target.value)}
              />
            </Field>
            {hasPassword ? (
              <Field label="Your password" error={fieldErrors.password}>
                <PasswordInput
                  name="password"
                  autoComplete="current-password"
                  maxLength={LIMITS.passwordMax}
                />
              </Field>
            ) : null}
          </ResponsiveDialogBody>
          <ResponsiveDialogFooter>
            <ResponsiveDialogClose asChild>
              <Button variant="ghost">Cancel</Button>
            </ResponsiveDialogClose>
            <Button type="submit" variant="danger" loading={pending} disabled={!confirmed}>
              Delete my account
            </Button>
          </ResponsiveDialogFooter>
        </form>
      </ResponsiveDialogContent>
    </ResponsiveDialog>
  );
}
