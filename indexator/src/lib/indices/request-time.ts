/**
 * The request-time boundary of the index services.
 *
 * Every read of this module depends on things that must never be captured in a prerender: the
 * clock (the demo provider's latest trading date, "created within N days", the trending window)
 * and a database whose local driver answers synchronously, so Next.js cannot see it as IO.
 * Without a marker, Cache Components would either bake such a result into a static shell or a
 * prefetch, or stop the render with a "used `new Date()`" error.
 *
 * `io()` is that marker. Outside a cache scope it never resolves during a prerender (build,
 * static shell, per-link prefetch), so nothing after it runs there and the surrounding
 * `<Suspense>` fallback is shipped instead. During a real request, inside `'use cache'`, in
 * Server Actions, Route Handlers, scripts and unit tests it resolves immediately.
 */

import "server-only";

import { io } from "next/cache";

/**
 * Await this before the first clock or database read of an exported function. It is safe to call
 * more than once per request.
 */
export function requestTime(): Promise<void> {
  return io();
}
