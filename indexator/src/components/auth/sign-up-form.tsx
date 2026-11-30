"use client";

import { useActionState, useEffect, useId, useState } from "react";
import Link from "next/link";
import { Check } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { checkUsernameAvailabilityAction, signUpAction } from "@/lib/auth/actions";
import { signUpSchema } from "@/lib/auth/schemas";
import type { ActionResult, FieldErrors } from "@/lib/auth/types";
import { LIMITS, newUsernameSchema } from "@/lib/domain/validators";

import { FormAlert } from "./form-alert";
import { PasswordChecklist } from "./password-checklist";
import { PasswordInput } from "./password-input";
import { normalizeUsernameInput, usernameFromSeed, withUsernameSuffix } from "./username";
import { useAuthForm } from "./use-auth-form";

const CHECK_DELAY_MS = 400;
/** How many numbered variants of a taken suggestion to try before handing over to the person. */
const MAX_SUGGESTION_SUFFIX = 9;
const FORMAT_HINT = `${LIMITS.usernameMin}–${LIMITS.usernameMax} lowercase letters, numbers or underscores.`;

type Availability =
  | { username: string; status: "available" }
  | { username: string; status: "taken"; reason: string }
  | { username: string; status: "unknown"; reason: string };

/**
 * The username field's live state: a suggestion derived from the name (or e-mail) until the
 * person types their own, and a debounced availability check against the server.
 */
function useUsername(displayName: string, email: string) {
  const [typed, setTyped] = useState<string | null>(null);
  const base = usernameFromSeed(displayName) || usernameFromSeed(email);
  const [suffix, setSuffix] = useState({ base, value: 1 });
  const suggestion = base ? withUsernameSuffix(base, suffix.base === base ? suffix.value : 1) : "";
  const isSuggested = typed === null;
  const username = typed ?? suggestion;

  const format = username ? newUsernameSchema.safeParse(username) : null;
  const formatError = format && !format.success ? (format.error.issues[0]?.message ?? null) : null;
  const [result, setResult] = useState<Availability | null>(null);

  useEffect(() => {
    if (!username || formatError) return;
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      const response = await checkUsernameAvailabilityAction(username).catch(() => null);
      if (cancelled) return;
      if (!response || !response.ok) {
        setResult({
          username,
          status: "unknown",
          reason: response?.error ?? "We could not check this username right now.",
        });
        return;
      }
      if (response.available) {
        setResult({ username, status: "available" });
        return;
      }
      setResult({
        username,
        status: "taken",
        reason: response.reason ?? "This username is taken.",
      });
      // A taken suggestion moves on to the next numbered variant by itself.
      if (isSuggested && base) {
        setSuffix((current) => {
          const value = current.base === base ? current.value : 1;
          return value < MAX_SUGGESTION_SUFFIX ? { base, value: value + 1 } : current;
        });
      }
    }, CHECK_DELAY_MS);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [username, formatError, isSuggested, base]);

  const current = result?.username === username ? result : null;
  return {
    username,
    isSuggested,
    formatError,
    checking: Boolean(username) && !formatError && current === null,
    availability: current,
    setTyped: (value: string) => setTyped(value === "" ? null : normalizeUsernameInput(value)),
  };
}

export interface SignUpFormProps {
  next: string;
}

/** Registration: name, e-mail, username (suggested + live-checked), password with the policy checklist. */
export function SignUpForm({ next }: SignUpFormProps) {
  const [state, dispatch, pending] = useActionState<ActionResult | null, FormData>(
    signUpAction,
    null,
  );
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const name = useUsername(displayName, email);
  const checklistId = useId();

  const usernameTaken = name.availability?.status === "taken" ? name.availability.reason : null;
  const { errors, clearError, onSubmit, formError, attempt } = useAuthForm(state, dispatch, {
    schema: signUpSchema,
    extraErrors: (): FieldErrors => (usernameTaken ? { username: [usernameTaken] } : {}),
  });

  const usernameError = errors.username ?? name.formatError ?? usernameTaken;
  let usernameStatus: React.ReactNode = null;
  if (!usernameError && name.username) {
    if (name.checking) {
      usernameStatus = (
        <span className="inline-flex items-center gap-1.5">
          <Spinner size="sm" label={null} /> Checking availability…
        </span>
      );
    } else if (name.availability?.status === "available") {
      usernameStatus = (
        <span className="text-gain inline-flex items-center gap-1.5 font-medium">
          <Check aria-hidden className="size-4" strokeWidth={2.5} />@{name.username} is available
          {name.isSuggested ? (
            <span className="text-ink-tertiary font-normal">· suggested</span>
          ) : null}
        </span>
      );
    } else if (name.availability?.status === "unknown") {
      usernameStatus = name.availability.reason;
    }
  }

  return (
    <form action={dispatch} onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
      <input type="hidden" name="next" value={next} />
      {formError ? <FormAlert key={attempt}>{formError}</FormAlert> : null}
      <Field label="Name" error={errors.displayName} hint="Shown on your profile and your indices.">
        <Input
          name="displayName"
          autoComplete="name"
          maxLength={LIMITS.displayNameMax}
          value={displayName}
          onChange={(event) => {
            setDisplayName(event.target.value);
            clearError("displayName");
          }}
        />
      </Field>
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
        label="Username"
        error={usernameError}
        hint={
          <span className="flex flex-col gap-1">
            <span aria-live="polite" className={usernameStatus ? undefined : "sr-only"}>
              {usernameStatus}
            </span>
            <span>{FORMAT_HINT}</span>
          </span>
        }
      >
        <Input
          name="username"
          autoComplete="username"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          maxLength={LIMITS.usernameMax}
          leading={<span className="text-base font-medium">@</span>}
          inputClassName="pl-8"
          value={name.username}
          onChange={(event) => {
            name.setTyped(event.target.value);
            clearError("username");
          }}
        />
      </Field>
      <Field label="Password" error={errors.password}>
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
      <p className="text-ink-tertiary text-sm text-pretty">
        By creating an account you agree to the{" "}
        <Link href="/legal/terms" className="link focus-ring rounded-sm">
          Terms
        </Link>{" "}
        and acknowledge the{" "}
        <Link href="/legal/privacy" className="link focus-ring rounded-sm">
          Privacy Policy
        </Link>
        .
      </p>
      <Button type="submit" fullWidth loading={pending}>
        Create account
      </Button>
    </form>
  );
}
