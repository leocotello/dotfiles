"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { saveDraftAction } from "@/lib/indices/actions";
import type { ISODate } from "@/lib/engine/types";

import { draftBlocker, draftPayload, type BuilderState } from "./state";

/** How long typing has to pause before a draft is saved. */
export const AUTOSAVE_DELAY_MS = 800;

export type SaveStatus =
  | { kind: "idle" }
  | { kind: "blocked"; message: string }
  | { kind: "saving" }
  | { kind: "saved"; weightsHeld: boolean }
  | { kind: "error"; message: string };

export type FlushResult = { ok: true; id: string } | { ok: false; error: string };

interface AutosaveOptions {
  state: BuilderState;
  enabled: boolean;
  today: ISODate;
  /** Called once, when the first save created the draft. */
  onCreated: (id: string, slug: string) => void;
}

/** The part of a draft that is compared to decide whether anything changed. */
function payloadKey(state: BuilderState): string {
  const { input } = draftPayload(state);
  return JSON.stringify({ ...input, id: undefined });
}

/**
 * Saves the builder as a draft through `saveDraftAction`, debounced, one request at a time. A draft
 * needs only a valid name. `flush()` saves immediately and resolves with the draft id (publishing
 * waits for it).
 */
export function useDraftAutosave({ state, enabled, today, onCreated }: AutosaveOptions) {
  const [status, setStatus] = useState<SaveStatus>(() =>
    state.id ? { kind: "saved", weightsHeld: false } : { kind: "idle" },
  );
  const latest = useRef(state);
  const idRef = useRef(state.id);
  const [savedKeyValue, setSavedKeyValue] = useState<string | null>(() =>
    state.id ? payloadKey(state) : null,
  );
  const savedKey = useRef(savedKeyValue);
  const inFlight = useRef<Promise<FlushResult> | null>(null);
  const onCreatedRef = useRef(onCreated);
  useEffect(() => {
    latest.current = state;
    onCreatedRef.current = onCreated;
  });

  const save = useCallback(async (): Promise<FlushResult> => {
    while (inFlight.current) await inFlight.current;
    const current = { ...latest.current, id: idRef.current };
    const blocker = draftBlocker(current, today);
    if (blocker) {
      setStatus(current.name.trim() ? { kind: "blocked", message: blocker } : { kind: "idle" });
      return { ok: false, error: blocker };
    }
    const key = payloadKey(current);
    if (current.id && key === savedKey.current) {
      setStatus((previous) =>
        previous.kind === "saved" ? previous : { kind: "saved", weightsHeld: false },
      );
      return { ok: true, id: current.id };
    }
    const { input, weightsHeld } = draftPayload(current);
    setStatus({ kind: "saving" });
    const request = (async (): Promise<FlushResult> => {
      try {
        const result = await saveDraftAction(input);
        if (!result.ok) {
          const field = result.fieldErrors ? Object.values(result.fieldErrors)[0]?.[0] : undefined;
          const message = field ?? result.error;
          setStatus({ kind: "error", message });
          return { ok: false, error: message };
        }
        if (!idRef.current) {
          idRef.current = result.id;
          onCreatedRef.current(result.id, result.slug);
        }
        savedKey.current = key;
        setSavedKeyValue(key);
        setStatus({ kind: "saved", weightsHeld });
        return { ok: true, id: result.id };
      } catch {
        const message = "We could not reach the server. Your changes are still here.";
        setStatus({ kind: "error", message });
        return { ok: false, error: message };
      }
    })();
    inFlight.current = request;
    try {
      return await request;
    } finally {
      inFlight.current = null;
    }
  }, [today]);

  const key = enabled ? payloadKey(state) : null;
  const dirty = key !== null && key !== savedKeyValue;

  useEffect(() => {
    if (!enabled || key === null || key === savedKeyValue) return;
    const timer = setTimeout(() => void save(), AUTOSAVE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [enabled, key, savedKeyValue, save]);

  useEffect(() => {
    if (!enabled) return;
    function onBeforeUnload(event: BeforeUnloadEvent) {
      const unsaved =
        inFlight.current !== null ||
        (payloadKey(latest.current) !== savedKey.current &&
          draftBlocker(latest.current, today) === null);
      if (unsaved) event.preventDefault();
    }
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [enabled, today]);

  return { status, dirty, flush: save, retry: () => void save() };
}
