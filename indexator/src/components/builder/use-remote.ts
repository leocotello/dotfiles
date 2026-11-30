"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export type RemoteResult<T> = { ok: true; value: T } | { ok: false; error: string };

export interface RemoteState<T> {
  /** The answer for the current key; the previous one is kept while a new key loads. */
  data: T | null;
  /** `true` when `data` belongs to the current key. */
  current: boolean;
  loading: boolean;
  error: string | null;
  retry: () => void;
}

/**
 * Loads `load()` whenever `key` changes (after `delay` ms), ignoring answers to keys that are no
 * longer current. `key = null` loads nothing.
 */
export function useRemote<T>(
  key: string | null,
  load: () => Promise<RemoteResult<T>>,
  delay = 250,
): RemoteState<T> {
  const [result, setResult] = useState<{ key: string; data: T | null; error: string | null }>();
  const [attempt, setAttempt] = useState(0);
  const loadRef = useRef(load);
  useEffect(() => {
    loadRef.current = load;
  });

  useEffect(() => {
    if (key === null) return;
    let active = true;
    const timer = setTimeout(async () => {
      try {
        const answer = await loadRef.current();
        if (!active) return;
        setResult(
          answer.ok
            ? { key, data: answer.value, error: null }
            : { key, data: null, error: answer.error },
        );
      } catch {
        if (active) {
          setResult({
            key,
            data: null,
            error: "We could not reach the server. Check your connection.",
          });
        }
      }
    }, delay);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [key, attempt, delay]);

  const retry = useCallback(() => {
    setResult((previous) => (previous ? { ...previous, error: null, key: "" } : previous));
    setAttempt((value) => value + 1);
  }, []);

  const current = key !== null && result?.key === key;
  return {
    data: result?.data ?? null,
    current,
    loading: key !== null && !current,
    error: current ? (result?.error ?? null) : null,
    retry,
  };
}
