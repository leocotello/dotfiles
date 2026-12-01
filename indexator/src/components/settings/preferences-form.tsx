"use client";

import { useState, useTransition } from "react";

import { setTheme } from "@/components/layout/theme-client";
import { Button, Field, FilterChip, SegmentedControl, Select } from "@/components/ui";
import { updateInterestsAction, updatePreferencesAction } from "@/lib/auth/actions";
import type { SessionUser } from "@/lib/auth/types";
import { CATEGORIES, type CategorySlug } from "@/lib/domain/categories";
import { CURRENCIES, INDEX_CURRENCIES, type IndexCurrency } from "@/lib/domain/currencies";
import { RETURN_TYPE_OPTIONS, type ReturnType } from "@/lib/domain/methodology";
import type { Theme, UserPreferencesPatch } from "@/lib/domain/preferences";

import { SaveStatus, useSaveState } from "./save-status";

const THEME_OPTIONS = [
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
  { value: "system", label: "System" },
] as const satisfies readonly { value: Theme; label: string }[];

const CURRENCY_OPTIONS = INDEX_CURRENCIES.map((code) => ({
  value: code,
  label: `${code} · ${CURRENCIES[code].name}`,
}));

/**
 * Settings → Preferences. Theme, return type and currency apply as soon as they change (the
 * theme also updates the `theme` cookie through `setTheme`, so the saved preference and the page
 * agree); interests are a multi-select with their own Save button.
 */
export function PreferencesForm({ user }: { user: SessionUser }) {
  const [theme, setThemeValue] = useState<Theme>(user.preferences.theme);
  const [returnType, setReturnType] = useState<ReturnType>(user.preferences.defaultReturnType);
  const [currency, setCurrency] = useState<IndexCurrency>(user.preferences.displayCurrency);
  const [display, setDisplay] = useSaveState();
  const [, startTransition] = useTransition();

  function save(patch: UserPreferencesPatch, undo: () => void) {
    setDisplay({ status: "saving" });
    startTransition(async () => {
      const result = await updatePreferencesAction(patch).catch(() => null);
      if (result?.ok) {
        setDisplay({ status: "saved" });
      } else {
        undo();
        setDisplay({
          status: "error",
          message: result?.error ?? "Your preference could not be saved. Please try again.",
        });
      }
    });
  }

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-5">
        <Field label="Theme" hint="System follows your device’s light or dark setting.">
          <SegmentedControl
            aria-label="Theme"
            options={THEME_OPTIONS}
            value={theme}
            onValueChange={(value) => {
              const previous = theme;
              setThemeValue(value);
              setTheme(value);
              save({ theme: value }, () => {
                setThemeValue(previous);
                setTheme(previous);
              });
            }}
          />
        </Field>
        <Field
          label="Default return type"
          hint="Preselected when you create a new index. An index page opens on the series its creator chose; you can always switch there."
        >
          <SegmentedControl
            aria-label="Default return type"
            options={RETURN_TYPE_OPTIONS.map((option) => ({
              value: option.id,
              label: option.label,
            }))}
            value={returnType}
            onValueChange={(value) => {
              const previous = returnType;
              setReturnType(value);
              save({ defaultReturnType: value }, () => setReturnType(previous));
            }}
          />
        </Field>
        <Field label="Default currency" hint="Preselected when you create a new index.">
          <Select
            options={CURRENCY_OPTIONS}
            value={currency}
            onValueChange={(value) => {
              const previous = currency;
              setCurrency(value);
              save({ displayCurrency: value }, () => setCurrency(previous));
            }}
            className="sm:max-w-xs"
          />
        </Field>
        <SaveStatus state={display} />
      </div>
      <InterestsForm initial={user.interests} />
    </div>
  );
}

function InterestsForm({ initial }: { initial: CategorySlug[] }) {
  const [saved, setSaved] = useState<CategorySlug[]>(initial);
  const [selected, setSelected] = useState<CategorySlug[]>(initial);
  const [state, setState] = useSaveState();
  const [pending, startTransition] = useTransition();
  const dirty = selected.length !== saved.length || selected.some((slug) => !saved.includes(slug));

  function toggle(slug: CategorySlug, on: boolean) {
    setSelected((current) => (on ? [...current, slug] : current.filter((value) => value !== slug)));
  }

  function submit() {
    setState({ status: "saving" });
    startTransition(async () => {
      const result = await updateInterestsAction({ interests: selected }).catch(() => null);
      if (result?.ok) {
        setSaved(result.interests);
        setSelected(result.interests);
        setState({ status: "saved" });
      } else {
        setState({
          status: "error",
          message: result?.error ?? "Your interests could not be saved. Please try again.",
        });
      }
    });
  }

  return (
    <div className="border-t border-line pt-6">
      <fieldset className="flex flex-col gap-4">
        <legend className="mb-1 text-sm font-medium text-ink">Interests</legend>
        <p className="text-sm text-pretty text-ink-secondary">
          Themes you care about. They shape the suggestions on your home page.
        </p>
        <div className="flex flex-wrap gap-2">
          {CATEGORIES.map((category) => (
            <FilterChip
              key={category.slug}
              pressed={selected.includes(category.slug)}
              onPressedChange={(on) => toggle(category.slug, on)}
            >
              {category.name}
            </FilterChip>
          ))}
        </div>
        <div className="flex flex-wrap items-center justify-end gap-3">
          <SaveStatus state={state} className="mr-auto" />
          <Button onClick={submit} loading={pending} disabled={!dirty}>
            Save interests
          </Button>
        </div>
      </fieldset>
    </div>
  );
}
