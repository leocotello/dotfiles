"use client";

import { Lock, LockOpen, RotateCcw, Scale } from "lucide-react";
import { useState } from "react";

import { AllocationBar, DonutChart } from "@/components/charts";
import {
  Button,
  DataBadge,
  ErrorState,
  IconButton,
  Input,
  RadioGroup,
  Skeleton,
  Slider,
} from "@/components/ui";
import { WEIGHTING_METHOD_OPTIONS, type WeightingMethod } from "@/lib/domain/methodology";
import { roundWeightsToBps } from "@/lib/engine/weights";
import { cn } from "@/lib/utils/cn";

import { CompanyMonogram } from "./step-companies";
import { weightShares, type BuilderConstituent } from "./state";
import type { StepProps } from "./step-props";
import { describeTotal, equalBps, formatBps, parsePercentInput } from "./weights";

/** Market-cap weights as the server calculated them (fractions by security id). */
export interface MarketCapView {
  weights: Readonly<Record<string, number>> | null;
  loading: boolean;
  error: string | null;
  retry: () => void;
}

interface WeightsStepProps extends StepProps {
  marketCap: MarketCapView;
}

/** Step 3: equal, custom or market-cap weights, with a live allocation picture. */
export function WeightsStep({
  state,
  dispatch,
  marketCap,
  showErrors,
  reference,
}: WeightsStepProps) {
  const method = state.weightingMethod;
  const shares = weightShares(state, marketCap.weights);

  return (
    <div className="flex flex-col gap-8">
      <RadioGroup<WeightingMethod>
        aria-label="Weighting method"
        variant="card"
        value={method}
        onValueChange={(next) => dispatch({ type: "setMethod", method: next })}
        options={WEIGHTING_METHOD_OPTIONS.map((option) => ({
          value: option.id,
          label: option.id === "equal" ? `${option.label} (default)` : option.label,
          description: option.description,
        }))}
      />

      {shares && shares.length > 0 ? (
        <section aria-labelledby="allocation-title" className="flex flex-col gap-4">
          <h2 id="allocation-title" className="heading-sm text-ink">
            Allocation
          </h2>
          <AllocationBar
            data={shares}
            label="Company weights"
            keepOrder
            editing={method === "custom"}
            showLegend={false}
          />
        </section>
      ) : null}

      {method === "custom" ? (
        <CustomWeights state={state} dispatch={dispatch} showErrors={showErrors} />
      ) : method === "market_cap" ? (
        <MarketCapWeights
          constituents={state.constituents}
          marketCap={marketCap}
          currency={state.currency}
          isDemo={reference.dataSource.isDemo}
        />
      ) : (
        <ReadOnlyWeights
          title="Equal weights"
          note="Every company gets the same share. Displayed weights are rounded so they add up to exactly 100%."
          constituents={state.constituents}
          bps={equalBps(state.constituents.length)}
        />
      )}

      {shares && shares.length > 0 ? (
        <section aria-labelledby="distribution-title" className="flex flex-col gap-3">
          <h2 id="distribution-title" className="heading-sm text-ink">
            Weight distribution
          </h2>
          <DonutChart
            data={shares}
            label="Company weights"
            keepOrder
            centerLabel={shares.length === 1 ? "company" : "companies"}
          />
        </section>
      ) : null}
    </div>
  );
}

/* --------------------------------- read-only list ------------------------------ */

function ReadOnlyWeights({
  title,
  note,
  constituents,
  bps,
  badge,
}: {
  title: string;
  note: React.ReactNode;
  constituents: readonly BuilderConstituent[];
  bps: readonly number[];
  badge?: React.ReactNode;
}) {
  return (
    <section aria-labelledby="weights-list-title" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <h2 id="weights-list-title" className="heading-sm text-ink">
          {title}
        </h2>
        {badge}
      </div>
      <p className="text-sm text-ink-secondary">{note}</p>
      <ul className="flex flex-col divide-y divide-line rounded-xl border border-line">
        {constituents.map((item, index) => (
          <li key={item.id} className="flex items-center gap-3 px-3 py-2.5">
            <CompanyMonogram ticker={item.company.ticker} size="sm" />
            <span className="min-w-0 flex-1 truncate text-base text-ink">{item.company.name}</span>
            <span className="font-mono text-sm text-ink tabular-nums">
              {formatBps(bps[index] ?? 0)}%
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function MarketCapWeights({
  constituents,
  marketCap,
  currency,
  isDemo,
}: {
  constituents: readonly BuilderConstituent[];
  marketCap: MarketCapView;
  currency: string;
  isDemo: boolean;
}) {
  const note = (
    <>
      Weights follow each company&rsquo;s latest market capitalization, converted to {currency}. The
      backtest uses today&rsquo;s share counts for every past date, so earlier weights are an
      approximation. A company without a share count gets an equal share.
    </>
  );
  if (marketCap.error) {
    return (
      <ErrorState
        size="sm"
        title="Market-cap weights are not available"
        body={marketCap.error}
        onRetry={marketCap.retry}
      />
    );
  }
  const weights = marketCap.weights;
  if (!weights || constituents.some((item) => !(item.id in weights))) {
    return (
      <div className="flex flex-col gap-2" aria-busy="true" aria-label="Loading market-cap weights">
        {constituents.map((item) => (
          <Skeleton key={item.id} className="h-10 w-full rounded-lg" />
        ))}
      </div>
    );
  }
  const rounded = roundWeightsToBps(
    Object.fromEntries(constituents.map((item) => [item.id, weights[item.id] ?? 0])),
  );
  return (
    <ReadOnlyWeights
      title="Market-cap weights"
      note={note}
      badge={isDemo ? <DataBadge kind="demo" short size="sm" /> : undefined}
      constituents={constituents}
      bps={constituents.map((item) => rounded[item.id] ?? 0)}
    />
  );
}

/* ---------------------------------- custom editor ------------------------------ */

function CustomWeights({
  state,
  dispatch,
  showErrors,
}: Pick<WeightsStepProps, "state" | "dispatch" | "showErrors">) {
  const summary = describeTotal(state.constituents);
  const zero = state.constituents.filter((item) => item.bps <= 0).length;
  const allLocked = state.constituents.every((item) => item.locked);
  return (
    <section aria-labelledby="custom-weights-title" className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h2 id="custom-weights-title" className="heading-sm text-ink">
          Your weights
        </h2>
        <p className="text-sm text-ink-secondary">
          Type a percentage or drag the slider (steps of 0.01%). Lock a weight to keep it when you
          distribute the rest.
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        <Button
          variant="outline"
          size="sm"
          leadingIcon={<Scale />}
          disabled={summary.remainder === 0 || allLocked}
          onClick={() => dispatch({ type: "distributeRest" })}
        >
          Distribute the rest evenly
        </Button>
        <Button
          variant="ghost"
          size="sm"
          leadingIcon={<RotateCcw />}
          onClick={() => dispatch({ type: "resetEqual" })}
        >
          Reset to equal
        </Button>
      </div>

      <ul className="flex flex-col divide-y divide-line rounded-xl border border-line">
        {state.constituents.map((item) => (
          <WeightRow
            key={item.id}
            item={item}
            onChange={(bps) => dispatch({ type: "setWeight", securityId: item.id, bps })}
            onToggleLock={() => dispatch({ type: "toggleLock", securityId: item.id })}
          />
        ))}
      </ul>

      <div
        role="status"
        aria-live="polite"
        data-testid="weights-total"
        className={cn(
          "flex flex-wrap items-baseline justify-between gap-2 rounded-lg px-3 py-2.5",
          summary.status === "complete" ? "bg-gain-subtle" : "bg-warning-subtle",
        )}
      >
        <span className="text-base font-medium text-ink">
          Total{" "}
          <span className="font-mono tabular-nums" data-testid="weights-total-value">
            {formatBps(summary.total)}%
          </span>
        </span>
        <span
          className={cn("text-sm", summary.status === "complete" ? "text-gain" : "text-warning")}
        >
          {summary.message}
          {summary.status === "complete" && zero > 0
            ? ` ${zero === 1 ? "One company is" : `${zero} companies are`} at 0%; give ${zero === 1 ? "it" : "them"} a weight or remove ${zero === 1 ? "it" : "them"}.`
            : null}
        </span>
      </div>
      {showErrors && summary.status !== "complete" ? (
        <p className="text-sm text-warning">Weights must total exactly 100.00% to continue.</p>
      ) : null}
    </section>
  );
}

function WeightRow({
  item,
  onChange,
  onToggleLock,
}: {
  item: BuilderConstituent;
  onChange: (bps: number) => void;
  onToggleLock: () => void;
}) {
  const [text, setText] = useState<string | null>(null);
  const name = item.company.name;
  const invalid = text !== null && parsePercentInput(text) === null;
  return (
    <li className="flex flex-col gap-2 px-3 py-3">
      <div className="flex items-center gap-3">
        <CompanyMonogram ticker={item.company.ticker} size="sm" />
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-base text-ink">{name}</span>
          <span className="font-mono text-xs text-ink-tertiary">{item.company.ticker}</span>
        </span>
        <Input
          inputMode="decimal"
          aria-label={`Weight of ${name}, percent`}
          aria-invalid={invalid || undefined}
          disabled={item.locked}
          className="w-28 shrink-0"
          inputClassName="text-right font-mono tabular-nums"
          trailing="%"
          value={text ?? formatBps(item.bps)}
          onFocus={(event) => {
            setText(formatBps(item.bps));
            event.currentTarget.select();
          }}
          onChange={(event) => {
            setText(event.target.value);
            const bps = parsePercentInput(event.target.value);
            if (bps !== null) onChange(bps);
          }}
          onBlur={() => setText(null)}
          onKeyDown={(event) => {
            if (event.key === "Enter") event.currentTarget.blur();
          }}
        />
        <IconButton
          aria-label={item.locked ? `Unlock ${name}` : `Lock ${name}`}
          aria-pressed={item.locked}
          variant={item.locked ? "secondary" : "ghost"}
          tooltip
          onClick={onToggleLock}
        >
          {item.locked ? <Lock /> : <LockOpen />}
        </IconButton>
      </div>
      <Slider
        aria-label={`Weight of ${name}`}
        min={0}
        max={100}
        step={0.01}
        disabled={item.locked}
        value={item.bps / 100}
        formatValue={(value) => `${value.toFixed(2)}%`}
        onValueChange={(value) => onChange(Math.round(value * 100))}
        className="py-3"
      />
    </li>
  );
}
