"use client";

import { useState, useTransition } from "react";

import { Button } from "@/components/ui/button";
import { FilterChip } from "@/components/ui/chip";
import { completeOnboardingAction } from "@/lib/auth/actions";
import { CATEGORIES, type CategorySlug } from "@/lib/domain/categories";
import { getIndexIcon } from "@/lib/domain/icon-registry";
import { pluralize } from "@/lib/utils/format";

import { FormAlert } from "./form-alert";

export interface OnboardingFormProps {
  /** Interests already on the account (pre-selected). */
  initialInterests: readonly CategorySlug[];
  /** Safe path to continue to afterwards. */
  next: string;
}

/** "What are you curious about?" — pick any number of categories, or skip. */
export function OnboardingForm({ initialInterests, next }: OnboardingFormProps) {
  const [selected, setSelected] = useState<ReadonlySet<CategorySlug>>(
    () => new Set(initialInterests),
  );
  const [error, setError] = useState<string | null>(null);
  const [pendingChoice, setPendingChoice] = useState<"save" | "skip" | null>(null);
  const [pending, startTransition] = useTransition();

  function toggle(slug: CategorySlug, on: boolean) {
    setSelected((current) => {
      const next = new Set(current);
      if (on) next.add(slug);
      else next.delete(slug);
      return next;
    });
  }

  function finish(choice: "save" | "skip") {
    setError(null);
    setPendingChoice(choice);
    startTransition(async () => {
      const interests = choice === "save" ? [...selected] : [];
      const result = await completeOnboardingAction({ interests, next });
      if (result && !result.ok) setError(result.error);
    });
  }

  const count = selected.size;
  return (
    <div className="flex flex-col gap-6">
      <fieldset className="flex flex-col gap-3">
        <legend className="sr-only">Categories you are interested in</legend>
        <div className="flex flex-wrap gap-2">
          {CATEGORIES.map((category) => {
            const Icon = getIndexIcon(category.icon);
            const slug = category.slug as CategorySlug;
            return (
              <FilterChip
                key={slug}
                pressed={selected.has(slug)}
                onPressedChange={(on) => toggle(slug, on)}
                icon={<Icon aria-hidden />}
                title={category.description}
                className="h-10 gap-2 px-4 pointer-coarse:h-11 [&_svg]:size-4"
              >
                {category.name}
              </FilterChip>
            );
          })}
        </div>
        <p aria-live="polite" className="text-ink-tertiary text-sm">
          {count === 0
            ? "Pick as many as you like, or skip this for now."
            : `${pluralize(count, "topic")} selected`}
        </p>
      </fieldset>
      {error ? <FormAlert>{error}</FormAlert> : null}
      <div className="flex flex-col gap-2">
        <Button
          type="button"
          fullWidth
          disabled={count === 0 || pending}
          loading={pending && pendingChoice === "save"}
          onClick={() => finish("save")}
        >
          Continue
        </Button>
        <Button
          type="button"
          variant="ghost"
          fullWidth
          disabled={pending}
          loading={pending && pendingChoice === "skip"}
          onClick={() => finish("skip")}
        >
          Skip for now
        </Button>
      </div>
    </div>
  );
}
