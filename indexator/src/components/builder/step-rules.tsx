"use client";

import { ChevronDown } from "lucide-react";

import { Field, Input, RadioGroup, SegmentedControl, Select } from "@/components/ui";
import { isBenchmarkId } from "@/lib/domain/benchmarks";
import { INDEX_CURRENCIES, isIndexCurrency } from "@/lib/domain/currencies";
import {
  REBALANCE_FREQUENCY_OPTIONS,
  RETURN_TYPE_OPTIONS,
  type RebalanceFrequency,
  type ReturnType,
} from "@/lib/domain/methodology";
import { EARLIEST_START_DATE } from "@/lib/indices/schemas";
import { formatDate } from "@/lib/utils/format";

import { coverageOf, startDateProblem } from "./state";
import type { StepProps } from "./step-props";

const NO_BENCHMARK = "none";

/** Step 4: rebalancing, start date and the optional settings, with sensible defaults. */
export function RulesStep({ state, dispatch, reference, showErrors }: StepProps) {
  const editing = state.mode === "edit";
  const dateProblem = startDateProblem(state, reference.today);
  const coverage = coverageOf(state.constituents);
  const benchmark = reference.benchmarks.find((item) => item.id === state.benchmarkId) ?? null;

  return (
    <div className="flex flex-col gap-8">
      <section aria-labelledby="rebalance-title" className="flex flex-col gap-3">
        <div className="flex flex-col gap-1">
          <h2 id="rebalance-title" className="heading-sm text-ink">
            Rebalancing
          </h2>
          <p className="text-sm text-ink-secondary">
            How often weights go back to their targets after prices move them.
          </p>
        </div>
        <RadioGroup<RebalanceFrequency>
          aria-labelledby="rebalance-title"
          value={state.rebalanceFrequency}
          onValueChange={(rebalanceFrequency) =>
            dispatch({ type: "patch", patch: { rebalanceFrequency } })
          }
          options={REBALANCE_FREQUENCY_OPTIONS.map((option) => ({
            value: option.id,
            label: option.id === "quarterly" ? `${option.label} (default)` : option.label,
            description: option.description,
          }))}
        />
      </section>

      <section aria-labelledby="start-title" className="flex flex-col gap-3">
        <h2 id="start-title" className="heading-sm text-ink">
          Start date
        </h2>
        {editing ? (
          <p className="text-base text-ink-secondary">
            {formatDate(state.startDate)}. A published index keeps the start date and currency it
            was published with.
          </p>
        ) : (
          <Field
            label="Calculate from"
            hideLabel
            error={showErrors || dateProblem ? dateProblem : null}
            hint={`The backtest starts here at 1,000. Earliest ${formatDate(EARLIEST_START_DATE)}; the default is three years ago.`}
          >
            <Input
              type="date"
              className="max-w-56"
              min={EARLIEST_START_DATE}
              max={reference.today}
              value={state.startDate}
              onChange={(event) =>
                dispatch({ type: "patch", patch: { startDate: event.target.value } })
              }
            />
          </Field>
        )}
      </section>

      <section aria-labelledby="coverage-title" className="flex flex-col gap-2">
        <h2 id="coverage-title" className="heading-sm text-ink">
          Geographic coverage
        </h2>
        {coverage.countries.length === 0 ? (
          <p className="text-sm text-ink-secondary">Add companies to see where they are based.</p>
        ) : (
          <>
            <p className="text-sm text-ink-secondary">
              Follows from the companies you picked:{" "}
              {coverage.countries.length === 1
                ? "one country"
                : `${coverage.countries.length} countries`}{" "}
              and{" "}
              {coverage.exchanges.length === 1
                ? "one exchange"
                : `${coverage.exchanges.length} exchanges`}
              .
            </p>
            <ul className="flex flex-wrap gap-2" aria-label="Countries">
              {coverage.countries.map((country) => (
                <li
                  key={country.code}
                  className="rounded-full border border-line px-3 py-1 text-sm text-ink"
                >
                  {country.name}{" "}
                  <span className="text-ink-tertiary tabular-nums">{country.count}</span>
                </li>
              ))}
            </ul>
            <p className="text-xs text-ink-tertiary">
              Listed on {coverage.exchanges.map((exchange) => exchange.code).join(", ")}.
            </p>
          </>
        )}
      </section>

      <details className="group rounded-xl border border-line">
        <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 rounded-xl px-4 py-3 text-base font-medium text-ink focus-ring [&::-webkit-details-marker]:hidden">
          Advanced options
          <ChevronDown
            aria-hidden
            className="size-4 text-ink-tertiary transition-transform group-open:rotate-180"
          />
        </summary>
        <div className="flex flex-col gap-6 px-4 pt-1 pb-5">
          <Field
            label="Benchmark"
            hint={
              benchmark
                ? `Shown next to your index for comparison. ${benchmark.note}.`
                : "Shown next to your index for comparison."
            }
          >
            <Select
              value={state.benchmarkId ?? NO_BENCHMARK}
              onValueChange={(value) =>
                dispatch({
                  type: "patch",
                  patch: { benchmarkId: isBenchmarkId(value) ? value : null },
                })
              }
              options={[
                ...reference.benchmarks.map((item) => ({ value: item.id, label: item.name })),
                { value: NO_BENCHMARK, label: "No benchmark" },
              ]}
            />
          </Field>

          <div className="flex flex-col gap-2">
            <span id="currency-label" className="text-sm font-medium text-ink">
              Currency
            </span>
            {editing ? (
              <p className="text-sm text-ink-secondary">
                {state.currency}. Fixed since publication.
              </p>
            ) : (
              <>
                <SegmentedControl
                  aria-label="Currency"
                  value={state.currency}
                  onValueChange={(value) => {
                    if (isIndexCurrency(value))
                      dispatch({ type: "patch", patch: { currency: value } });
                  }}
                  options={INDEX_CURRENCIES.map((code) => ({ value: code, label: code }))}
                />
                <p className="text-xs text-ink-tertiary">
                  Prices in other currencies are converted with daily exchange rates.
                </p>
              </>
            )}
          </div>

          <div className="flex flex-col gap-2">
            <span className="text-sm font-medium text-ink">Default return type</span>
            <SegmentedControl<ReturnType>
              aria-label="Default return type"
              value={state.defaultReturnType}
              onValueChange={(defaultReturnType) =>
                dispatch({ type: "patch", patch: { defaultReturnType } })
              }
              options={RETURN_TYPE_OPTIONS.map((option) => ({
                value: option.id,
                label: option.label,
              }))}
            />
            <p className="text-xs text-ink-tertiary">
              {
                RETURN_TYPE_OPTIONS.find((option) => option.id === state.defaultReturnType)
                  ?.description
              }{" "}
              Both are always calculated.
            </p>
          </div>
        </div>
      </details>
    </div>
  );
}
