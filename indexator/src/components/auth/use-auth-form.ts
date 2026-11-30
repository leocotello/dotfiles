"use client";

import { startTransition, useState } from "react";
import type { z } from "zod";

import type { ActionResult, FieldErrors } from "@/lib/auth/types";

/** Groups zod issues by their top-level field, first message first. */
function issuesByField(error: z.ZodError): FieldErrors {
  const result: FieldErrors = {};
  for (const issue of error.issues) {
    const key = issue.path.length > 0 ? String(issue.path[0]) : "form";
    (result[key] ??= []).push(issue.message);
  }
  return result;
}

export interface UseAuthFormOptions {
  /** Instant client check run before submitting (the server action validates again). */
  schema?: z.ZodType;
  /** Extra client-side errors, e.g. a username the live check found taken. */
  extraErrors?: () => FieldErrors;
}

/**
 * Field errors and submission for the auth forms, around a `useActionState` dispatcher.
 *
 * - Server field errors replace the client ones whenever a new action state arrives.
 * - Editing a field clears its error (`clearError(name)`).
 * - `onSubmit` validates first and focuses the first invalid control; otherwise it dispatches the
 *   form data itself. Dispatching from `onSubmit` (instead of letting React run the form `action`)
 *   keeps the form from being reset after a failed attempt, so people do not retype everything.
 *   The form keeps `action={dispatch}` too, so it still works before hydration.
 */
export function useAuthForm(
  state: ActionResult | null,
  dispatch: (formData: FormData) => void,
  { schema, extraErrors }: UseAuthFormOptions = {},
) {
  const [errors, setErrors] = useState<FieldErrors>({});
  const [seenState, setSeenState] = useState(state);
  // Bumped per server response: use it as the form alert's `key`, so a repeated error is re-announced.
  const [attempt, setAttempt] = useState(0);
  if (state !== seenState) {
    setSeenState(state);
    setAttempt((value) => value + 1);
    setErrors(state && !state.ok ? (state.fieldErrors ?? {}) : {});
  }

  function clearError(name: string) {
    setErrors((current) => {
      if (!(name in current)) return current;
      const next = { ...current };
      delete next[name];
      return next;
    });
  }

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const formData = new FormData(form);
    const found: FieldErrors = {};
    if (schema) {
      const parsed = schema.safeParse(Object.fromEntries(formData));
      if (!parsed.success) Object.assign(found, issuesByField(parsed.error));
    }
    Object.assign(found, extraErrors?.());
    if (Object.keys(found).length > 0) {
      setErrors(found);
      const first = Array.from(form.elements).find(
        (element): element is HTMLInputElement =>
          element instanceof HTMLInputElement && element.name in found,
      );
      first?.focus();
      return;
    }
    setErrors({});
    startTransition(() => dispatch(formData));
  }

  const formError = state && !state.ok ? state.error : null;
  return { errors, clearError, onSubmit, formError, attempt };
}
