"use client";

import { Check, Globe, Lock, X } from "lucide-react";
import { useState } from "react";

import { Button, Field, Input, RadioGroup, Spinner } from "@/components/ui";
import type { IndexVisibility } from "@/lib/domain/methodology";
import { checkSlugAvailabilityAction } from "@/lib/indices/actions";
import type { SlugAvailability } from "@/lib/indices/types";

import { useRemote } from "./use-remote";

export type PublishOutcome = { ok: true } | { ok: false; error: string; slugError?: string };

/** Public or private, an optional custom address, and the Publish button. */
export function PublishPanel({
  indexId,
  currentSlug,
  blocker,
  onPublish,
}: {
  /** The draft's id, once it has been saved. */
  indexId: string | null;
  /** The address the draft already has. */
  currentSlug: string | null;
  /** Why publishing is not possible yet, or `null`. */
  blocker: string | null;
  onPublish: (visibility: IndexVisibility, slug: string | null) => Promise<PublishOutcome>;
}) {
  const [visibility, setVisibility] = useState<IndexVisibility>("public");
  const [slug, setSlug] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ form?: string; slug?: string } | null>(null);
  const wanted = slug.trim().toLowerCase();

  const availability = useRemote<SlugAvailability>(
    wanted && indexId ? `${indexId}:${wanted}` : null,
    async () => {
      const result = await checkSlugAvailabilityAction({
        slug: wanted,
        indexId: indexId ?? undefined,
      });
      return result.ok ? { ok: true, value: result } : { ok: false, error: result.error };
    },
    350,
  );
  const slugTaken = availability.current && availability.data && !availability.data.available;
  const checking = Boolean(wanted) && availability.loading;
  const slugMessage =
    error?.slug ??
    (slugTaken ? (availability.data?.reason ?? "This address is not available.") : null);

  async function publish() {
    setBusy(true);
    setError(null);
    const outcome = await onPublish(visibility, wanted || null);
    if (!outcome.ok) {
      setError({ form: outcome.slugError ? undefined : outcome.error, slug: outcome.slugError });
      setBusy(false);
    }
  }

  return (
    <section
      aria-labelledby="publish-title"
      className="flex flex-col gap-6 rounded-2xl border border-line bg-surface p-4 sm:p-6"
    >
      <div className="flex flex-col gap-1">
        <h2 id="publish-title" className="heading-md text-ink">
          Publish
        </h2>
        <p className="text-sm text-ink-secondary">
          Publishing starts the live record from today. Everything before today stays a backtest.
        </p>
      </div>

      <RadioGroup<IndexVisibility>
        aria-label="Who can see it"
        variant="card"
        value={visibility}
        onValueChange={setVisibility}
        options={[
          {
            value: "public",
            label: "Public",
            icon: <Globe />,
            description: "Anyone can find, follow and share it. It appears in Explore and search.",
          },
          {
            value: "private",
            label: "Private",
            icon: <Lock />,
            description: "Only you can open it. You can make it public later.",
          },
        ]}
      />

      <Field
        label="Custom address"
        optional
        error={slugMessage}
        hint={
          wanted
            ? undefined
            : currentSlug
              ? `Leave empty to use /i/${currentSlug}.`
              : "Lowercase letters, numbers and hyphens."
        }
      >
        <Input
          value={slug}
          onChange={(event) => {
            setSlug(event.target.value);
            if (error?.slug) setError(null);
          }}
          leading={<span className="font-mono text-sm text-ink-tertiary">/i/</span>}
          inputClassName="font-mono"
          placeholder={currentSlug ?? "my-index"}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          maxLength={60}
          trailing={
            wanted ? (
              checking ? (
                <Spinner size="xs" label="Checking the address" />
              ) : availability.current && availability.data?.available ? (
                <Check aria-label="Available" className="size-4 text-gain" />
              ) : slugTaken ? (
                <X aria-label="Not available" className="size-4 text-loss" />
              ) : null
            ) : null
          }
        />
      </Field>
      <p aria-live="polite" className="sr-only">
        {wanted && availability.current
          ? availability.data?.available
            ? `/i/${availability.data.slug} is available.`
            : slugMessage
          : ""}
      </p>

      {error?.form || blocker ? (
        <p role="alert" className="text-sm text-loss">
          {error?.form ?? blocker}
        </p>
      ) : null}

      <Button
        size="lg"
        fullWidth
        loading={busy}
        disabled={busy || Boolean(blocker) || checking || Boolean(slugTaken)}
        onClick={publish}
      >
        {visibility === "public" ? "Publish index" : "Publish privately"}
      </Button>
    </section>
  );
}
