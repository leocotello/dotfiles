/** Receives one line of progress output (`console.log` in the CLI, a no-op in tests). */
export type SeedLogger = (message: string) => void;

/** User id by sample username. */
export type AccountIds = ReadonlyMap<string, string>;

/** Index id by example slug. */
export type ExampleIds = ReadonlyMap<string, string>;

/** The value a lookup must find; throws naming the key otherwise. */
export function required<V>(map: ReadonlyMap<string, V>, key: string, what: string): V {
  const value = map.get(key);
  if (value === undefined) throw new Error(`[seed] Unknown ${what} "${key}".`);
  return value;
}
