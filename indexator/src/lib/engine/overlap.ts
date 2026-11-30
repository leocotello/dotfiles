/**
 * Comparing the composition of two indices.
 */

import type { WeightMap } from "./weights";

/** A constituent held by both indices. */
export interface SharedConstituent {
  id: string;
  /** Weight in the first / second index, as fractions of that index. */
  weightA: number;
  weightB: number;
  /** `min(weightA, weightB)`: this constituent's share of the weight overlap. */
  overlap: number;
}

function positiveShares(weights: WeightMap): Map<string, number> {
  const shares = new Map<string, number>();
  let total = 0;
  for (const id of Object.keys(weights)) {
    const weight = weights[id];
    if (!Number.isFinite(weight) || weight <= 0) continue;
    shares.set(id, weight);
    total += weight;
  }
  for (const [id, weight] of shares) shares.set(id, weight / total);
  return shares;
}

/**
 * The constituents two indices have in common (positive weight in both), largest overlap first
 * (ties in id order). Each side is rescaled to sum to 1 before comparing.
 */
export function sharedConstituents(a: WeightMap, b: WeightMap): SharedConstituent[] {
  const sharesA = positiveShares(a);
  const sharesB = positiveShares(b);
  const shared: SharedConstituent[] = [];
  for (const [id, weightA] of sharesA) {
    const weightB = sharesB.get(id);
    if (weightB === undefined) continue;
    shared.push({ id, weightA, weightB, overlap: Math.min(weightA, weightB) });
  }
  return shared.sort((x, y) =>
    y.overlap !== x.overlap ? y.overlap - x.overlap : x.id < y.id ? -1 : x.id > y.id ? 1 : 0,
  );
}

/**
 * Weight overlap of two indices: `Σ min(w_a, w_b)` over the constituents they share. 0 = nothing
 * in common, 1 = identical weights. Each side is rescaled to sum to 1 before comparing.
 */
export function weightOverlap(a: WeightMap, b: WeightMap): number {
  const total = sharedConstituents(a, b).reduce((sum, shared) => sum + shared.overlap, 0);
  return Math.min(1, total);
}
