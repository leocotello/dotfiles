/** What a control shows when the request never reached the server (offline, server down). */
export const UNREACHABLE_MESSAGE =
  "Could not reach the server. Check your connection and try again.";

export interface Unreachable {
  ok: false;
  code: "unreachable";
  error: string;
}

/**
 * Calls a server action and turns a rejected call into a failure result. A server action throws
 * when the network fails; inside a transition that error would reach the route error boundary and
 * replace the whole page, so every social control calls its actions through this.
 */
export async function reachServer<T>(call: () => Promise<T>): Promise<T | Unreachable> {
  try {
    return await call();
  } catch {
    return { ok: false, code: "unreachable", error: UNREACHABLE_MESSAGE };
  }
}
