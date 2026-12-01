/**
 * Exposures of the builder's target weights. The preview's server exposures are the drifted
 * weights at the end of the backtest; the builder shows the targets the user set instead, so the
 * composition, sector and country charts all describe the same weights.
 */

import { computeExposure } from "@/lib/engine/exposures";
import type { ExposureSlice } from "@/lib/engine/types";

import type { BuilderCompany } from "./types";

export interface TargetExposures {
  company: ExposureSlice[];
  sector: ExposureSlice[];
  country: ExposureSlice[];
}

/**
 * Sector, country and per-company breakdowns of target weights. `companies` supplies the reference
 * facts; a member without them is counted as unclassified.
 */
export function targetExposures(
  targets: readonly { securityId: string; name: string; targetWeight: number }[],
  companies: ReadonlyMap<string, Pick<BuilderCompany, "sector" | "country" | "countryName">>,
): TargetExposures {
  const weights: Record<string, number> = {};
  const names = new Map<string, string>();
  for (const item of targets) {
    weights[item.securityId] = item.targetWeight;
    names.set(item.securityId, item.name);
  }
  const countryNames = new Map<string, string>();
  for (const company of companies.values()) countryNames.set(company.country, company.countryName);
  return {
    company: computeExposure(weights, (id) => id, { labelFor: (id) => names.get(id) ?? id }),
    sector: computeExposure(weights, (id) => companies.get(id)?.sector),
    country: computeExposure(weights, (id) => companies.get(id)?.country, {
      labelFor: (code) => countryNames.get(code) ?? code,
    }),
  };
}
