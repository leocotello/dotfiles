export type MarketDataErrorCode =
  | "UNAVAILABLE"
  | "RATE_LIMITED"
  | "NOT_FOUND"
  | "UNAUTHORIZED"
  | "BAD_RESPONSE";

/**
 * The one error type providers throw. Callers branch on `code` to decide between "retry later",
 * "show no data" and "configuration problem" instead of parsing messages.
 */
export class MarketDataError extends Error {
  readonly code: MarketDataErrorCode;

  constructor(code: MarketDataErrorCode, message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = "MarketDataError";
    this.code = code;
  }
}

/** Works across module instances (dev hot reload, separate bundles), unlike `instanceof`. */
export function isMarketDataError(error: unknown): error is MarketDataError {
  return (
    error instanceof Error &&
    error.name === "MarketDataError" &&
    typeof (error as { code?: unknown }).code === "string"
  );
}
