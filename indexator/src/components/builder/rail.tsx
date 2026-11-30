"use client";

import Link from "next/link";

import { AllocationBar } from "@/components/charts";
import { IndexCover } from "@/components/index";
import { getCategory } from "@/lib/domain/categories";
import { WEIGHTING_METHODS } from "@/lib/domain/methodology";
import { cn } from "@/lib/utils/cn";

import type { BuilderState, WeightShare } from "./state";
import { formatBps, totalBps } from "./weights";

/** "Based on <name> by @user" — the link to the index a draft was duplicated from. */
export function Attribution({ state, className }: { state: BuilderState; className?: string }) {
  if (!state.forkedFrom) return null;
  return (
    <p className={cn("text-sm text-ink-secondary", className)}>
      Based on{" "}
      <Link href={`/i/${state.forkedFrom.slug}`} className="link">
        {state.forkedFrom.name}
      </Link>{" "}
      by{" "}
      <Link href={`/u/${state.forkedFrom.creator.username}`} className="link">
        @{state.forkedFrom.creator.username}
      </Link>
    </p>
  );
}

/** The live summary beside the form on wide screens (and on top of it on phones). */
export function SummaryRail({
  state,
  shares,
  compact = false,
}: {
  state: BuilderState;
  shares: WeightShare[] | null;
  compact?: boolean;
}) {
  const count = state.constituents.length;
  const category = getCategory(state.category);
  const custom = state.weightingMethod === "custom";
  const total = custom ? totalBps(state.constituents) : count > 0 ? 10_000 : 0;
  const name = state.name.trim() || "Untitled index";

  if (compact) {
    return (
      <div className="flex items-center gap-3 rounded-xl border border-line bg-surface p-3">
        <IndexCover icon={state.icon} color={state.color} size="sm" />
        <div className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-sm font-medium text-ink">{name}</span>
          <span className="text-xs text-ink-tertiary tabular-nums">
            {count} {count === 1 ? "company" : "companies"} ·{" "}
            {WEIGHTING_METHODS[state.weightingMethod].shortLabel}
          </span>
        </div>
        {count > 0 && shares ? (
          <div className="w-20">
            <AllocationBar
              data={shares}
              label="Company weights"
              size="thin"
              keepOrder
              showLegend={false}
            />
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <aside
      aria-label="Summary"
      className="flex flex-col gap-5 rounded-2xl border border-line bg-surface p-5"
    >
      <div className="flex items-start gap-4">
        <IndexCover icon={state.icon} color={state.color} size="lg" />
        <div className="flex min-w-0 flex-col gap-1">
          {category ? <span className="eyebrow text-ink-tertiary">{category.name}</span> : null}
          <span className="display-xs break-words text-ink">{name}</span>
        </div>
      </div>
      {state.tagline.trim() ? (
        <p className="line-clamp-3 text-sm text-ink-secondary">{state.tagline}</p>
      ) : null}
      <Attribution state={state} />
      <dl className="grid grid-cols-2 gap-3">
        <div>
          <dt className="text-xs text-ink-tertiary">Companies</dt>
          <dd className="font-mono text-lg text-ink tabular-nums">{count}</dd>
        </div>
        <div>
          <dt className="text-xs text-ink-tertiary">Total weight</dt>
          <dd
            className={cn(
              "font-mono text-lg tabular-nums",
              count > 0 && total !== 10_000 ? "text-warning" : "text-ink",
            )}
          >
            {formatBps(total)}%
          </dd>
        </div>
      </dl>
      {count > 0 ? (
        shares ? (
          <AllocationBar
            data={shares}
            label="Company weights"
            keepOrder
            editing={custom}
            maxSegments={6}
          />
        ) : (
          <p className="text-sm text-ink-tertiary">Calculating market-cap weights…</p>
        )
      ) : (
        <p className="text-sm text-ink-tertiary">Companies you add appear here.</p>
      )}
      <p className="text-xs text-ink-tertiary">{WEIGHTING_METHODS[state.weightingMethod].label}</p>
    </aside>
  );
}
