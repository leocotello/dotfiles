"use client";

import { useEffect } from "react";

import { recordIndexViewAction } from "@/lib/social/actions";

/**
 * Counts one view of an index after the page has rendered in a browser (never during a render or
 * a prerender). The server counts a visitor at most once per 30 minutes and never the owner.
 */
export function ViewRecorder({ indexId }: { indexId: string }) {
  useEffect(() => {
    recordIndexViewAction({ indexId }).catch(() => {
      // A missed view count is not worth interrupting the visitor for.
    });
  }, [indexId]);
  return null;
}
