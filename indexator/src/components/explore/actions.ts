"use server";

import { z } from "zod";

import { getViewer } from "@/lib/auth";
import { listIndexCards } from "@/lib/indices";
import { parseIndexListParams } from "@/lib/indices/schemas";
import type { IndexCardData } from "@/lib/indices/types";

import { BROWSE_PAGE_SIZE } from "./browse-params";

const loadMoreInput = z
  .object({
    /** The list's search params, as in the browse URL (`category=energy&sort=recent`). */
    search: z.string().max(2000),
    cursor: z.string().min(1).max(200),
  })
  .strict();

export type LoadMoreResult =
  | { ok: true; items: IndexCardData[]; nextCursor: string | null }
  | { ok: false; error: string };

/**
 * The next page of a browse list for "Load more". Read-only: the filters are parsed exactly as the
 * page parses them and the list is always public indices only, as the viewer sees them.
 */
export async function loadMoreIndicesAction(input: unknown): Promise<LoadMoreResult> {
  const parsed = loadMoreInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: "That list could not be loaded." };

  const params: Record<string, string[]> = {};
  for (const [key, value] of new URLSearchParams(parsed.data.search)) {
    (params[key] ??= []).push(value);
  }
  const query = parseIndexListParams(params);
  const viewer = await getViewer();
  const page = await listIndexCards(
    { ...query, scope: "public", cursor: parsed.data.cursor, limit: BROWSE_PAGE_SIZE },
    viewer,
  );
  return { ok: true, items: page.items, nextCursor: page.nextCursor };
}
