"use client";

import { useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { SlidersHorizontal } from "lucide-react";

import {
  Button,
  Chip,
  FilterChip,
  Label,
  Select,
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui";
import { CATEGORIES } from "@/lib/domain/categories";
import { countryName } from "@/lib/domain/countries";
import { exchangeCode, getExchange } from "@/lib/domain/exchanges";
import type { PeriodKey } from "@/lib/engine";
import type { IndexListFacet, IndexListFacets, IndexListQuery } from "@/lib/indices/types";
import { cn } from "@/lib/utils/cn";
import { pluralize } from "@/lib/utils/format";

import {
  activeFilters,
  BROWSE_PATH,
  BROWSE_SORTS,
  browseHref,
  browseQuery,
  clearFilters,
  CONSTITUENT_RANGES,
  constituentRangeOf,
  CREATED_WITHIN,
  PERIOD_OPTIONS,
  periodOf,
  sortOf,
  valuesOf,
  type BrowseSort,
} from "./browse-params";

const ANY = "any";

export interface BrowseControlsProps {
  /** The list query the page was rendered for (`parseIndexListParams` of the URL). */
  query: IndexListQuery;
  facets: IndexListFacets;
  /** Indices matching `query`, all pages. */
  total: number;
  /** The page the filters navigate on (default `/explore/all`). */
  path?: string;
  /**
   * The category comes from the page path (`/explore/<category>`): no category filter, and `query`
   * must not carry one.
   */
  fixedCategory?: boolean;
  /** The results (server-rendered); dimmed while a new filter is on its way. */
  children: React.ReactNode;
}

/**
 * Filters, sort and period of a browse list, all kept in the URL (every change is a navigation, so
 * links are shareable and Back undoes a filter). Desktop: a filter rail beside the results. Phones:
 * a "Filters" button with the applied count that opens a bottom sheet. Active filters show as
 * removable chips with "Clear all"; the result count is announced politely.
 */
export function BrowseControls({
  query: rawQuery,
  facets,
  total,
  path = BROWSE_PATH,
  fixedCategory = false,
  children,
}: BrowseControlsProps) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [sheetOpen, setSheetOpen] = useState(false);
  const query = browseQuery(rawQuery);
  const [draft, setDraft] = useState<IndexListQuery>(query);

  const chips = activeFilters(query);

  function navigate(next: IndexListQuery) {
    startTransition(() => router.push(browseHref(browseQuery(next), path), { scroll: false }));
  }

  function openSheet(open: boolean) {
    if (open) setDraft(query);
    setSheetOpen(open);
  }

  const sort = sortOf(query);
  const sortOptions = [
    ...(sort === "relevance" ? [{ value: "relevance", label: "Best match" }] : []),
    ...BROWSE_SORTS,
  ];

  return (
    <div className="xl:grid xl:grid-cols-[15rem_minmax(0,1fr)] xl:items-start xl:gap-10">
      <aside aria-labelledby="filters-title" className="hidden xl:sticky xl:top-24 xl:block">
        <h2 id="filters-title" className="mb-4 heading-sm text-ink">
          Filters
        </h2>
        <FilterForm
          value={query}
          onChange={navigate}
          facets={facets}
          fixedCategory={fixedCategory}
        />
      </aside>

      <div className="flex min-w-0 flex-col gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <Sheet open={sheetOpen} onOpenChange={openSheet}>
            <Button
              variant="outline"
              size="md"
              leadingIcon={<SlidersHorizontal aria-hidden />}
              onClick={() => openSheet(true)}
              aria-label={chips.length ? `Filters, ${chips.length} applied` : "Filters"}
              className="xl:hidden"
            >
              Filters
              {chips.length ? (
                <span
                  aria-hidden
                  className="ml-0.5 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-accent px-1.5 text-xs font-semibold text-on-accent tabular-nums"
                >
                  {chips.length}
                </span>
              ) : null}
            </Button>
            <SheetContent side="bottom" className="xl:hidden">
              <SheetHeader>
                <SheetTitle>Filters</SheetTitle>
                <SheetDescription>Narrow the list by what the indices hold.</SheetDescription>
              </SheetHeader>
              <SheetBody className="overflow-y-auto">
                <FilterForm
                  value={draft}
                  onChange={setDraft}
                  facets={facets}
                  fixedCategory={fixedCategory}
                />
              </SheetBody>
              <SheetFooter className="flex-row gap-2">
                <Button variant="ghost" onClick={() => setDraft(clearFilters(draft))}>
                  Reset
                </Button>
                <Button
                  className="min-w-0 flex-1"
                  onClick={() => {
                    setSheetOpen(false);
                    navigate(draft);
                  }}
                >
                  Show results
                </Button>
              </SheetFooter>
            </SheetContent>
          </Sheet>

          <p aria-live="polite" className="mr-auto text-sm text-ink-secondary tabular-nums">
            {pending ? "Updating…" : pluralize(total, "index", "indices")}
          </p>

          <Select
            aria-label="Sort by"
            size="md"
            className="w-auto min-w-40"
            options={sortOptions}
            value={sort}
            onValueChange={(value) => navigate({ ...query, sort: value as BrowseSort })}
          />
          <Select
            aria-label="Return period"
            size="md"
            className="w-auto min-w-24"
            options={PERIOD_OPTIONS.map((option) => ({
              value: option.value,
              label: option.ariaLabel,
            }))}
            value={periodOf(query)}
            onValueChange={(value) => navigate({ ...query, period: value as PeriodKey })}
          />
        </div>

        {chips.length ? (
          <div
            className="flex flex-wrap items-center gap-2"
            aria-label="Active filters"
            role="group"
          >
            {chips.map((chip) => (
              <Chip
                key={chip.id}
                data-filter={chip.id}
                onRemove={() => navigate(chip.without)}
                removeLabel={`Remove filter: ${chip.label}`}
              >
                {chip.label}
              </Chip>
            ))}
            <Button variant="ghost" size="sm" onClick={() => navigate(clearFilters(query))}>
              Clear all
            </Button>
          </div>
        ) : null}

        <div
          aria-busy={pending}
          className={cn("transition-opacity duration-fast", pending && "opacity-60")}
        >
          {children}
        </div>
      </div>
    </div>
  );
}

interface FilterFormProps {
  value: IndexListQuery;
  onChange: (next: IndexListQuery) => void;
  facets: IndexListFacets;
  fixedCategory: boolean;
}

function FilterGroup({
  title,
  children,
  id,
}: {
  title: string;
  id: string;
  children: React.ReactNode;
}) {
  return (
    <fieldset aria-labelledby={id} className="flex flex-col gap-2.5">
      <legend id={id} className="mb-0.5 text-sm font-medium text-ink">
        {title}
      </legend>
      {children}
    </fieldset>
  );
}

function facetOptions(
  facets: readonly IndexListFacet[],
  selected: string | undefined,
  label: (value: string) => string,
) {
  const options = facets.map((facet) => ({
    value: facet.value,
    label: `${label(facet.value)} (${facet.count})`,
  }));
  if (selected && !facets.some((facet) => facet.value === selected)) {
    options.unshift({ value: selected, label: label(selected) });
  }
  return [{ value: ANY, label: "Any" }, ...options];
}

function marketLabel(mic: string): string {
  const exchange = getExchange(mic);
  return exchange ? `${exchange.code} · ${exchange.name}` : exchangeCode(mic);
}

/** The narrowing filters, shared by the desktop rail (applies at once) and the phone sheet (a draft). */
function FilterForm({ value, onChange, facets, fixedCategory }: FilterFormProps) {
  // The rail and the phone sheet each render a form: ids must not collide.
  const fieldId = useId();
  const categories = valuesOf(value, "category");
  const single = (key: "country" | "market" | "sector" | "industry") => valuesOf(value, key)[0];
  const setSingle = (key: "country" | "market" | "sector" | "industry") => (next: string) =>
    onChange({ ...value, [key]: next === ANY ? undefined : [next] });
  const range = constituentRangeOf(value);
  const customRange =
    range === undefined &&
    (value.minConstituents !== undefined || value.maxConstituents !== undefined);

  return (
    <div className="flex flex-col gap-6">
      {fixedCategory ? null : (
        <FilterGroup title="Category" id="filter-category">
          <div className="flex flex-wrap gap-1.5">
            {CATEGORIES.map((category) => {
              const pressed = categories.includes(category.slug);
              return (
                <FilterChip
                  key={category.slug}
                  pressed={pressed}
                  onPressedChange={(next) =>
                    onChange({
                      ...value,
                      category: next
                        ? [...categories, category.slug]
                        : categories.filter((slug) => slug !== category.slug),
                    })
                  }
                >
                  {category.name}
                </FilterChip>
              );
            })}
          </div>
        </FilterGroup>
      )}

      <FilterGroup title="Holds a company" id="filter-holdings">
        <p className="-mt-1 text-xs text-ink-tertiary">
          At least one constituent matches everything you pick here.
        </p>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${fieldId}-country`} className="font-normal text-ink-secondary">
            Country
          </Label>
          <Select
            id={`${fieldId}-country`}
            options={facetOptions(facets.countries, single("country"), countryName)}
            value={single("country") ?? ANY}
            onValueChange={setSingle("country")}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${fieldId}-market`} className="font-normal text-ink-secondary">
            Market
          </Label>
          <Select
            id={`${fieldId}-market`}
            options={facetOptions(facets.markets, single("market"), marketLabel)}
            value={single("market") ?? ANY}
            onValueChange={setSingle("market")}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${fieldId}-sector`} className="font-normal text-ink-secondary">
            Sector
          </Label>
          <Select
            id={`${fieldId}-sector`}
            options={facetOptions(facets.sectors, single("sector"), (sector) => sector)}
            value={single("sector") ?? ANY}
            onValueChange={setSingle("sector")}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${fieldId}-industry`} className="font-normal text-ink-secondary">
            Industry
          </Label>
          <Select
            id={`${fieldId}-industry`}
            options={facetOptions(facets.industries, single("industry"), (industry) => industry)}
            value={single("industry") ?? ANY}
            onValueChange={setSingle("industry")}
          />
        </div>
      </FilterGroup>

      <FilterGroup title="Number of companies" id="filter-size">
        <div className="flex flex-wrap gap-1.5">
          <FilterChip
            pressed={range === undefined && !customRange}
            onPressedChange={() =>
              onChange({ ...value, minConstituents: undefined, maxConstituents: undefined })
            }
          >
            Any
          </FilterChip>
          {CONSTITUENT_RANGES.map((option) => (
            <FilterChip
              key={option.id}
              pressed={range === option.id}
              onPressedChange={(next) =>
                onChange({
                  ...value,
                  minConstituents: next ? option.min : undefined,
                  maxConstituents: next ? option.max : undefined,
                })
              }
            >
              {option.label}
            </FilterChip>
          ))}
        </div>
      </FilterGroup>

      <FilterGroup title="Created" id="filter-created">
        <div className="flex flex-wrap gap-1.5">
          <FilterChip
            pressed={value.createdWithinDays === undefined}
            onPressedChange={() => onChange({ ...value, createdWithinDays: undefined })}
          >
            Any time
          </FilterChip>
          {CREATED_WITHIN.map((days) => (
            <FilterChip
              key={days}
              pressed={value.createdWithinDays === days}
              onPressedChange={(next) =>
                onChange({ ...value, createdWithinDays: next ? days : undefined })
              }
            >
              Last {days} days
            </FilterChip>
          ))}
        </div>
      </FilterGroup>
    </div>
  );
}
