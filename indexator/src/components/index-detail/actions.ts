"use server";

import { z } from "zod";

import { getViewer } from "@/lib/auth";
import { listComments } from "@/lib/social";
import type { CommentPage } from "@/lib/social/types";

import { loadChartPayload } from "./chart-data";
import type { ChartPayload } from "./chart-payload";

/**
 * Read-only actions of the index page. Both answer for the session's viewer and say "not found"
 * for anything that viewer may not see, exactly like the page itself.
 */

type ReadResult<T extends object> = ({ ok: true } & T) | { ok: false; error: string };

const NOT_FOUND = { ok: false, error: "This index is not available." } as const;

const chartInput = z.object({
  slug: z.string().min(1).max(80),
  returnType: z.enum(["total", "price"]),
  benchmark: z.boolean(),
});

/** Chart data for another return type or with / without the benchmark overlay. */
export async function loadIndexChartAction(
  input: z.input<typeof chartInput>,
): Promise<ReadResult<{ chart: ChartPayload }>> {
  const parsed = chartInput.safeParse(input);
  if (!parsed.success) return NOT_FOUND;
  const { slug, returnType, benchmark } = parsed.data;
  const chart = await loadChartPayload(slug, await getViewer(), { returnType, benchmark });
  return chart ? { ok: true, chart } : NOT_FOUND;
}

const commentsInput = z.object({
  indexId: z.string().min(1).max(64),
  cursor: z.string().min(1).max(200),
});

/** The next page of comment threads. */
export async function loadCommentsAction(
  input: z.input<typeof commentsInput>,
): Promise<ReadResult<{ page: CommentPage }>> {
  const parsed = commentsInput.safeParse(input);
  if (!parsed.success) return NOT_FOUND;
  const page = await listComments(parsed.data.indexId, await getViewer(), {
    cursor: parsed.data.cursor,
  });
  return page ? { ok: true, page } : NOT_FOUND;
}
