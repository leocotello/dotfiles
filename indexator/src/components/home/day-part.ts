export type DayPart = "morning" | "afternoon" | "evening";

/** Part of the day for a greeting, from an hour 0–23. */
export function dayPartOf(hour: number): DayPart {
  if (hour >= 5 && hour < 12) return "morning";
  if (hour >= 12 && hour < 18) return "afternoon";
  return "evening";
}
