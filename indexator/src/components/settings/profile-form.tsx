"use client";

import Link from "next/link";
import { useActionState, useEffect, useState } from "react";
import { Check } from "lucide-react";

import { FormAlert } from "@/components/auth/form-alert";
import { useAuthForm } from "@/components/auth/use-auth-form";
import { normalizeUsernameInput } from "@/components/auth/username";
import { Avatar, Button, Field, Input, Spinner, Switch, Textarea } from "@/components/ui";
import { checkUsernameAvailabilityAction, updateProfileAction } from "@/lib/auth/actions";
import { profileUpdateSchema } from "@/lib/auth/schemas";
import type { ActionResult, FieldErrors, SessionUser } from "@/lib/auth/types";
import { INDEX_COLOR_LABELS, INDEX_COLORS, type IndexColor } from "@/lib/domain/colors";
import { LIMITS, newUsernameSchema } from "@/lib/domain/validators";
import { cn } from "@/lib/utils/cn";

import { SampleAccountNotice } from "./settings-section";

const CHECK_DELAY_MS = 400;

type Availability =
  | { username: string; status: "available" }
  | { username: string; status: "taken" | "unknown"; reason: string };

/** Debounced availability check of a *changed* username (the current one is always fine). */
function useAvailability(username: string, current: string, formatError: string | null) {
  const [result, setResult] = useState<Availability | null>(null);
  const unchanged = username === current;
  useEffect(() => {
    if (unchanged || !username || formatError) return;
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
      } else if (response.available) {
        setResult({ username, status: "available" });
      } else {
        setResult({
          username,
          status: "taken",
          reason: response.reason ?? "This username is taken.",
        });
      }
    }, CHECK_DELAY_MS);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [username, unchanged, formatError]);
  const latest = result?.username === username ? result : null;
  return {
    unchanged,
    checking: !unchanged && Boolean(username) && !formatError && latest === null,
    availability: unchanged ? null : latest,
  };
}

/** Settings → Profile: name, username, bio, avatar colour and the private-profile switch. */
export function ProfileForm({ user }: { user: SessionUser }) {
  const [state, dispatch, pending] = useActionState<
    ActionResult<{ user: SessionUser }> | null,
    FormData
  >(updateProfileAction, null);
  const saved = state?.ok ? state.user : null;
  const base = saved ?? user;

  const [displayName, setDisplayName] = useState(user.displayName);
  const [username, setUsername] = useState(user.username);
  const [bio, setBio] = useState(user.bio ?? "");
  const [color, setColor] = useState<IndexColor>(user.avatarColor);
  const [isPrivate, setIsPrivate] = useState(user.isPrivate);

  const format =
    username && username !== base.username ? newUsernameSchema.safeParse(username) : null;
  const formatError = format && !format.success ? (format.error.issues[0]?.message ?? null) : null;
  const check = useAvailability(username, base.username, formatError);
  const taken =
    check.availability && check.availability.status === "taken" ? check.availability.reason : null;

  const { errors, clearError, onSubmit, formError, attempt } = useAuthForm(state, dispatch, {
    schema: profileUpdateSchema,
    extraErrors: (): FieldErrors => (taken ? { username: [taken] } : {}),
  });

  const usernameError = errors.username ?? formatError ?? taken;
  let usernameStatus: React.ReactNode = null;
  if (!usernameError && !check.unchanged) {
    if (check.checking) {
      usernameStatus = (
        <span className="inline-flex items-center gap-1.5">
          <Spinner size="sm" label={null} /> Checking availability…
        </span>
      );
    } else if (check.availability?.status === "available") {
      usernameStatus = (
        <span className="inline-flex items-center gap-1.5 font-medium text-gain">
          <Check aria-hidden className="size-4" strokeWidth={2.5} />@{username} is available
        </span>
      );
    } else if (check.availability?.status === "unknown") {
      usernameStatus = check.availability.reason;
    }
  }

  return (
    <form action={dispatch} onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
      {formError ? <FormAlert key={attempt}>{formError}</FormAlert> : null}
      {saved ? (
        <FormAlert key={`saved-${attempt}`} tone="success">
          Profile saved.{" "}
          <Link href={`/u/${saved.username}`} className="link rounded-sm focus-ring">
            View your profile
          </Link>
        </FormAlert>
      ) : null}

      <div className="flex items-center gap-4">
        <Avatar name={displayName || user.displayName} color={color} size="xl" decorative />
        <p className="text-sm text-pretty text-ink-secondary">
          Your avatar shows your initials on the colour you choose.
        </p>
      </div>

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

      {user.isSample ? (
        <div className="flex flex-col gap-2">
          <input type="hidden" name="username" value={user.username} />
          <p className="text-sm font-medium text-ink">Username</p>
          <p className="text-base text-ink-secondary">@{user.username}</p>
          <SampleAccountNotice>
            This is the shared demo account, so its username cannot be changed. Create your own
            account to pick a username.
          </SampleAccountNotice>
        </div>
      ) : (
        <Field
          label="Username"
          error={usernameError}
          hint={
            <span className="flex flex-col gap-1">
              <span aria-live="polite" className={usernameStatus ? undefined : "sr-only"}>
                {usernameStatus}
              </span>
              <span>
                {`${LIMITS.usernameMin}–${LIMITS.usernameMax} lowercase letters, numbers or underscores. Changing it changes your profile link.`}
              </span>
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
            value={username}
            onChange={(event) => {
              setUsername(normalizeUsernameInput(event.target.value));
              clearError("username");
            }}
          />
        </Field>
      )}

      <Field label="Bio" optional error={errors.bio}>
        <Textarea
          name="bio"
          rows={3}
          autoGrow
          maxRows={8}
          showCount
          maxLength={LIMITS.bioMax}
          value={bio}
          onChange={(event) => {
            setBio(event.target.value);
            clearError("bio");
          }}
        />
      </Field>

      <fieldset className="flex flex-col gap-3">
        <legend className="mb-3 text-sm font-medium text-ink">Avatar colour</legend>
        <div className="flex flex-wrap gap-1">
          {INDEX_COLORS.map((value) => (
            <label
              key={value}
              data-index-color={value}
              className="relative grid size-11 cursor-pointer place-items-center rounded-full"
            >
              <input
                type="radio"
                name="avatarColor"
                value={value}
                checked={color === value}
                onChange={() => setColor(value)}
                className="peer sr-only"
              />
              <span className="sr-only">{INDEX_COLOR_LABELS[value]}</span>
              <span
                aria-hidden
                className={cn(
                  "grid size-8 place-items-center rounded-full bg-ix text-ix-on ring-offset-2 ring-offset-surface transition-shadow",
                  "peer-focus-visible:ring-2 peer-focus-visible:ring-focus",
                  color === value && "ring-2 ring-ink",
                )}
              >
                {color === value ? <Check className="size-4" strokeWidth={2.5} /> : null}
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <Switch
        name="isPrivate"
        checked={isPrivate}
        onCheckedChange={setIsPrivate}
        label="Private profile"
        description="Only your name, username and avatar are shown to others. Your bio, follower lists and followed indices stay hidden. Public indices you publish can still be found on Explore."
      />

      <div className="flex justify-end">
        <Button type="submit" loading={pending}>
          Save profile
        </Button>
      </div>
    </form>
  );
}
