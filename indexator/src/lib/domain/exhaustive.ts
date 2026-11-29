/**
 * Builds a literal tuple that must list **every** member of a string union, so an option list can
 * never silently fall behind the type it enumerates:
 *
 *   const IDS = allOf<WeightingMethod>()(["equal", "custom", "market_cap"]);
 *
 * Leaving a member out (or adding an unknown one) is a compile error. The result keeps its literal
 * tuple type, so it works with `z.enum(IDS)` and Drizzle's `text({ enum: IDS })`.
 */
export function allOf<Union extends string>() {
  return <const Listed extends readonly Union[]>(
    ids: Listed & ([Union] extends [Listed[number]] ? unknown : never),
  ): Listed => ids;
}
