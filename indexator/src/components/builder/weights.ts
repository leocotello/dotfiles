/**
 * Custom-weight editing for the builder. Pure and unit-tested.
 *
 * Weights are whole basis points (1 bp = 0.01%, 10,000 bp = 100%), so the running total is exact
 * and "100.00%" means exactly that. Each control changes only its own company; the total may
 * differ from 100% while the user is editing and the step blocks until it is exact again.
 */

import { apportion, BPS_PER_UNIT } from "@/lib/engine/weights";

export const TOTAL_BPS = BPS_PER_UNIT;

export interface WeightEntry {
  id: string;
  bps: number;
  /** A locked weight is left alone by "Distribute the rest evenly" and by adds and removals. */
  locked: boolean;
}

export function totalBps(entries: readonly Pick<WeightEntry, "bps">[]): number {
  return entries.reduce((sum, entry) => sum + entry.bps, 0);
}

/** `true` when every weight is above 0% and the total is exactly 100.00%. */
export function isComplete(entries: readonly Pick<WeightEntry, "bps">[]): boolean {
  return (
    entries.length > 0 && entries.every((entry) => entry.bps > 0) && totalBps(entries) === TOTAL_BPS
  );
}

/** Equal weights for `count` companies in basis points, summing to exactly 10,000. */
export function equalBps(count: number): number[] {
  return count > 0
    ? apportion(
        Array.from({ length: count }, () => 1),
        TOTAL_BPS,
      )
    : [];
}

function clampBps(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(TOTAL_BPS, Math.max(0, Math.round(value)));
}

function replaceOpen<T extends WeightEntry>(entries: readonly T[], open: readonly number[]): T[] {
  let cursor = 0;
  return entries.map((entry) => (entry.locked ? entry : { ...entry, bps: open[cursor++] }));
}

/** Sets one company's weight. Nothing else moves; a locked weight stays as it is. */
export function setWeight<T extends WeightEntry>(
  entries: readonly T[],
  id: string,
  bps: number,
): T[] {
  return entries.map((entry) =>
    entry.id === id && !entry.locked ? { ...entry, bps: clampBps(bps) } : entry,
  );
}

export function toggleLock<T extends WeightEntry>(entries: readonly T[], id: string): T[] {
  return entries.map((entry) => (entry.id === id ? { ...entry, locked: !entry.locked } : entry));
}

/** Equal weights for everyone, with every lock released. */
export function resetToEqual<T extends WeightEntry>(entries: readonly T[]): T[] {
  const shares = equalBps(entries.length);
  return entries.map((entry, index) => ({ ...entry, bps: shares[index], locked: false }));
}

/**
 * Spreads what is missing from 100% evenly over the unlocked companies — or, when the total is
 * over 100%, takes the excess from them evenly without pushing any weight below zero. Locked
 * weights never move; with nothing unlocked the entries come back unchanged.
 */
export function distributeRemainder<T extends WeightEntry>(entries: readonly T[]): T[] {
  const open = entries.filter((entry) => !entry.locked);
  const remainder = TOTAL_BPS - totalBps(entries);
  if (remainder === 0 || open.length === 0) return [...entries];

  const next = open.map((entry) => entry.bps);
  if (remainder > 0) {
    const shares = apportion(
      open.map(() => 1),
      remainder,
    );
    shares.forEach((share, index) => {
      next[index] += share;
    });
    return replaceOpen(entries, next);
  }

  let excess = -remainder;
  while (excess > 0) {
    const active = next.flatMap((bps, index) => (bps > 0 ? [index] : []));
    if (active.length === 0) break;
    const cuts = apportion(
      active.map(() => 1),
      excess,
    );
    active.forEach((index, position) => {
      const cut = Math.min(next[index], cuts[position]);
      next[index] -= cut;
      excess -= cut;
    });
  }
  return replaceOpen(entries, next);
}

/**
 * Adds a company to a custom-weighted list. It gets an equal share (100% / n), taken first from
 * whatever is still unallocated and then proportionally from the unlocked companies, so a total
 * of 100% stays 100%.
 */
export function addEntry<T extends WeightEntry>(
  entries: readonly T[],
  added: Omit<T, "bps" | "locked">,
): T[] {
  const share = Math.round(TOTAL_BPS / (entries.length + 1));
  const unallocated = Math.max(0, TOTAL_BPS - totalBps(entries));
  const fromUnallocated = Math.min(share, unallocated);
  const open = entries.filter((entry) => !entry.locked);
  const openTotal = totalBps(open);
  const fromOpen = Math.min(share - fromUnallocated, openTotal);
  const scaled = apportion(
    open.map((entry) => entry.bps),
    openTotal - fromOpen,
  );
  return [
    ...replaceOpen(entries, scaled),
    { ...added, bps: fromUnallocated + fromOpen, locked: false } as T,
  ];
}

/**
 * Removes a company from a custom-weighted list and hands its weight to the unlocked companies
 * in proportion to their own (equally when they are all at 0%).
 */
export function removeEntry<T extends WeightEntry>(entries: readonly T[], id: string): T[] {
  const removed = entries.find((entry) => entry.id === id);
  const rest = entries.filter((entry) => entry.id !== id);
  if (!removed || removed.bps === 0) return rest;
  const open = rest.filter((entry) => !entry.locked);
  if (open.length === 0) return rest;
  const current = open.map((entry) => entry.bps);
  const basis = current.some((bps) => bps > 0) ? current : current.map(() => 1);
  return replaceOpen(rest, apportion(basis, totalBps(open) + removed.bps));
}

export type TotalStatus = "complete" | "under" | "over";

export interface TotalSummary {
  total: number;
  /** Positive = still to allocate, negative = over 100%. */
  remainder: number;
  status: TotalStatus;
  /** One short sentence for the running-total line. */
  message: string;
}

/** `3334` → `"33.34"`. */
export function formatBps(bps: number): string {
  return (bps / 100).toFixed(2);
}

export function describeTotal(entries: readonly Pick<WeightEntry, "bps">[]): TotalSummary {
  const total = totalBps(entries);
  const remainder = TOTAL_BPS - total;
  if (remainder === 0) {
    return { total, remainder, status: "complete", message: "Adds up to exactly 100%." };
  }
  return remainder > 0
    ? {
        total,
        remainder,
        status: "under",
        message: `${formatBps(remainder)}% left to allocate.`,
      }
    : {
        total,
        remainder,
        status: "over",
        message: `${formatBps(-remainder)}% over 100%.`,
      };
}

/**
 * Reads what a user typed into a percent field ("12", "12.5", "12,5 %") as basis points, clamped
 * to 0–100%. `null` for anything that is not a number.
 */
export function parsePercentInput(text: string): number | null {
  const cleaned = text.replace(/[%\s]/g, "").replace(",", ".");
  if (!/^\d{0,3}(\.\d*)?$/.test(cleaned) || cleaned === "" || cleaned === ".") return null;
  const value = Number(cleaned);
  return Number.isFinite(value) ? clampBps(value * 100) : null;
}
