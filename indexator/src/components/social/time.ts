import { formatDate } from "@/lib/utils/format";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/**
 * Short relative time for feeds and notifications: "just now", "5 min ago", "3 h ago",
 * "2 d ago", then the date ("Nov 3, 2026") from a week on. `now` is passed in so the result is
 * deterministic and identical on server and client.
 */
export function formatRelativeTime(value: Date, now: Date): string {
  const elapsed = now.getTime() - value.getTime();
  if (elapsed < MINUTE) return "just now";
  if (elapsed < HOUR) return `${Math.floor(elapsed / MINUTE)} min ago`;
  if (elapsed < DAY) return `${Math.floor(elapsed / HOUR)} h ago`;
  if (elapsed < 7 * DAY) return `${Math.floor(elapsed / DAY)} d ago`;
  return formatDate(value, "medium");
}
