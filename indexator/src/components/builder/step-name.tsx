"use client";

import { Check } from "lucide-react";
import { useState } from "react";

import { IndexCover } from "@/components/index";
import { Field, Input, Select, Textarea } from "@/components/ui";
import { CATEGORIES, isCategorySlug } from "@/lib/domain/categories";
import { INDEX_COLOR_LABELS, INDEX_COLORS } from "@/lib/domain/colors";
import { INDEX_ICON_COMPONENTS } from "@/lib/domain/icon-registry";
import { INDEX_ICONS } from "@/lib/domain/icons";
import { LIMITS } from "@/lib/domain/validators";
import { cn } from "@/lib/utils/cn";

import { NAME_MAX, nameStepErrors, TAGLINE_MAX } from "./state";
import type { StepProps } from "./step-props";

type Touched = Partial<Record<"name" | "tagline" | "thesis" | "category", boolean>>;

function iconLabel(name: string): string {
  return name.replace(/-/g, " ");
}

/** Step 1: name, one-line description, thesis, category and cover. */
export function NameStep({ state, dispatch, showErrors }: StepProps) {
  const [touched, setTouched] = useState<Touched>({});
  const errors = nameStepErrors(state);
  const visible = (field: keyof Touched) => (showErrors || touched[field] ? errors[field] : null);
  const leave = (field: keyof Touched) => () =>
    setTouched((previous) => (previous[field] ? previous : { ...previous, [field]: true }));

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-5">
        <Field label="Name" error={visible("name")} hint={`${NAME_MAX} characters at most.`}>
          <Input
            value={state.name}
            maxLength={NAME_MAX}
            autoComplete="off"
            placeholder="The Next Generation Index"
            onChange={(event) => dispatch({ type: "patch", patch: { name: event.target.value } })}
            onBlur={leave("name")}
          />
        </Field>
        <Field
          label="Description"
          optional
          error={visible("tagline")}
          hint="One line that tells people what the idea is."
        >
          <Textarea
            value={state.tagline}
            rows={2}
            maxLength={TAGLINE_MAX}
            showCount
            placeholder="Publicly traded companies founded by entrepreneurs under 25."
            onChange={(event) =>
              dispatch({ type: "patch", patch: { tagline: event.target.value } })
            }
            onBlur={leave("tagline")}
          />
        </Field>
        <Field
          label="Thesis"
          optional
          error={visible("thesis")}
          hint="Why these companies belong together. Shown on the index page."
        >
          <Textarea
            value={state.thesis}
            rows={4}
            autoGrow
            maxRows={14}
            maxLength={LIMITS.thesisMax}
            onChange={(event) => dispatch({ type: "patch", patch: { thesis: event.target.value } })}
            onBlur={leave("thesis")}
          />
        </Field>
        <Field label="Category" error={visible("category")}>
          <Select
            value={state.category ?? ""}
            placeholder="Choose a category"
            options={CATEGORIES.map((category) => ({
              value: category.slug,
              label: category.name,
              description: category.description,
            }))}
            onValueChange={(category) => {
              if (!isCategorySlug(category)) return;
              dispatch({ type: "setCategory", category });
              leave("category")();
            }}
          />
        </Field>
      </div>

      <section aria-labelledby="builder-cover-title" className="flex flex-col gap-4">
        <div className="flex items-center gap-4">
          <IndexCover
            icon={state.icon}
            color={state.color}
            size="xl"
            label={`Cover: ${iconLabel(state.icon)} on ${INDEX_COLOR_LABELS[state.color]}`}
          />
          <div className="flex min-w-0 flex-col gap-1">
            <h2 id="builder-cover-title" className="heading-sm text-ink">
              Cover
            </h2>
            <p className="text-sm text-ink-secondary">
              Pick an icon and a colour. It appears on cards, the index page and share images.
            </p>
          </div>
        </div>

        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-sm font-medium text-ink">Colour</legend>
          <div role="group" aria-label="Cover colour" className="flex flex-wrap gap-2">
            {INDEX_COLORS.map((color) => {
              const selected = state.color === color;
              return (
                <button
                  key={color}
                  type="button"
                  aria-pressed={selected}
                  aria-label={INDEX_COLOR_LABELS[color]}
                  data-index-color={color}
                  onClick={() => dispatch({ type: "patch", patch: { color } })}
                  className={cn(
                    "grid size-11 place-items-center rounded-full border-2 bg-ix text-ix-on focus-ring transition-transform duration-fast",
                    selected ? "scale-105 border-ink" : "border-transparent",
                  )}
                >
                  {selected ? <Check className="size-5" aria-hidden /> : null}
                </button>
              );
            })}
          </div>
        </fieldset>

        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-sm font-medium text-ink">Icon</legend>
          <div
            role="group"
            aria-label="Cover icon"
            data-index-color={state.color}
            className="grid grid-cols-[repeat(auto-fill,minmax(2.75rem,1fr))] gap-1.5"
          >
            {INDEX_ICONS.map((name) => {
              const Icon = INDEX_ICON_COMPONENTS[name];
              const selected = state.icon === name;
              return (
                <button
                  key={name}
                  type="button"
                  aria-pressed={selected}
                  aria-label={iconLabel(name)}
                  title={iconLabel(name)}
                  onClick={() => dispatch({ type: "setIcon", icon: name })}
                  className={cn(
                    "grid size-11 place-items-center rounded-lg border focus-ring transition-colors duration-fast",
                    selected
                      ? "border-transparent bg-ix text-ix-on"
                      : "border-line text-ink-secondary hover:bg-fill-hover",
                  )}
                >
                  <Icon className="size-5" aria-hidden />
                </button>
              );
            })}
          </div>
        </fieldset>
      </section>
    </div>
  );
}
