"use client";

import { useEffect, useRef, useState } from "react";
import { CircleAlert, CircleCheck } from "lucide-react";

import { Spinner } from "@/components/ui";
import { cn } from "@/lib/utils/cn";

export type SaveState =
  | { status: "idle" }
  | { status: "saving" }
  | { status: "saved" }
  | { status: "error"; message: string };

/**
 * The save state of an instantly-applied settings group. "Saved" fades back to idle after a few
 * seconds; errors stay until the next attempt.
 */
export function useSaveState() {
  const [state, setState] = useState<SaveState>({ status: "idle" });
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  function set(next: SaveState) {
    window.clearTimeout(timer.current);
    setState(next);
    if (next.status === "saved") {
      timer.current = window.setTimeout(() => setState({ status: "idle" }), 3000);
    }
  }
  return [state, set] as const;
}

/** A polite live region next to a settings group: "Saving…", "Saved", or the error. */
export function SaveStatus({ state, className }: { state: SaveState; className?: string }) {
  return (
    <p
      aria-live="polite"
      className={cn("flex min-h-5 items-center gap-1.5 text-sm", className)}
      role={state.status === "error" ? "alert" : undefined}
    >
      {state.status === "saving" ? (
        <span className="inline-flex items-center gap-1.5 text-ink-tertiary">
          <Spinner size="sm" label={null} /> Saving…
        </span>
      ) : state.status === "saved" ? (
        <span className="inline-flex items-center gap-1.5 font-medium text-gain">
          <CircleCheck aria-hidden className="size-4" /> Saved
        </span>
      ) : state.status === "error" ? (
        <span className="inline-flex items-center gap-1.5 text-loss">
          <CircleAlert aria-hidden className="size-4" /> {state.message}
        </span>
      ) : null}
    </p>
  );
}
