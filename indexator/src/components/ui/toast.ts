"use client";

import { toast } from "sonner";

/**
 * Brief, non-blocking feedback after an action ("Saved to your library").
 *
 * `toast("…")`, `toast.success`, `toast.error`, `toast.info`, `toast.warning`, `toast.promise`
 * and `toast.dismiss` come straight from sonner. Keep messages to one short sentence; anything
 * the user must act on belongs in the page, not in a toast.
 */
export { toast };

/** The shape every Server Action returns (see the engineering brief). */
type ActionResult = { ok: true } | { ok: false; error: string };

/**
 * Reports the result of a Server Action: `success` on `ok`, otherwise the action's own error
 * message. Returns `result.ok` so callers can chain follow-up work.
 *
 * @example
 * const result = await saveIndexAction(id);
 * if (toastResult(result, "Saved to your library")) router.refresh();
 */
export function toastResult(result: ActionResult, success?: string): boolean {
  if (result.ok) {
    if (success) toast.success(success);
    return true;
  }
  toast.error(result.error);
  return false;
}
