import "server-only";

import type { ReturnType } from "@/lib/engine/types";
import { getIndexSeries } from "@/lib/indices";
import type { Viewer } from "@/lib/indices/types";

import { encodeChartPayload, type ChartPayload } from "./chart-payload";

/**
 * Everything the index page's chart needs for one return type: the full history (the chart cuts
 * the periods out of it), the benchmark aligned to it when asked for, and the latest session's
 * intraday path. `null` when the viewer may not see the index.
 */
export async function loadChartPayload(
  slug: string,
  viewer: Viewer,
  options: { returnType: ReturnType; benchmark: boolean },
): Promise<ChartPayload | null> {
  const [all, latest] = await Promise.all([
    getIndexSeries(slug, viewer, {
      period: "ALL",
      returnType: options.returnType,
      withBenchmark: options.benchmark,
    }),
    getIndexSeries(slug, viewer, { period: "1D", returnType: options.returnType }),
  ]);
  if (!all) return null;
  return encodeChartPayload(all, latest?.intraday ?? null);
}
