/**
 * Tick placement for the hand-built SVG charts. Labels are measured (estimated) before they are
 * placed so they never collide, repeat or clip, down to a 240px-wide plot.
 */

import type { ScaleLinear, ScaleTime } from "d3-scale";
import { utcDay, utcHour, utcMinute, utcMonth, utcWeek, utcYear, type TimeInterval } from "d3-time";

import { estimateTextWidth, formatDateTick, type DateTickUnit } from "./format";

export interface PlacedTick {
  value: number;
  position: number;
  label: string;
}

/** Nice value ticks for a plot of `height` px: roughly one every 48px, at least three. */
export function valueTicks(
  scale: ScaleLinear<number, number>,
  height: number,
  format: (ticks: readonly number[]) => (value: number) => string,
): PlacedTick[] {
  const count = Math.max(3, Math.min(6, Math.floor(height / 48)));
  const ticks = scale.ticks(count);
  const formatter = format(ticks);
  return ticks.map((value) => ({ value, position: scale(value), label: formatter(value) }));
}

/** Candidate intervals per label unit, finest first. Each one lands on a boundary its label names. */
const INTERVALS: Record<DateTickUnit, (TimeInterval | null)[]> = {
  time: [
    utcMinute.every(15),
    utcMinute.every(30),
    utcHour.every(1),
    utcHour.every(2),
    utcHour.every(3),
    utcHour.every(6),
  ],
  day: [utcDay.every(1), utcDay.every(2), utcWeek, utcWeek.every(2), utcMonth.every(1)],
  month: [
    utcMonth.every(1),
    utcMonth.every(2),
    utcMonth.every(3),
    utcMonth.every(6),
    utcYear.every(1),
  ],
  year: [
    utcYear.every(1),
    utcYear.every(2),
    utcYear.every(5),
    utcYear.every(10),
    utcYear.every(20),
  ],
};

const SAMPLE_LABEL: Record<DateTickUnit, string> = {
  time: "00:00",
  day: "Nov 30",
  month: "2026",
  year: "2026",
};

/**
 * Date ticks for an x-axis `width` px wide, on calendar boundaries of the label unit (hours,
 * days/weeks, months, years). Labels keep at least 16px between them, never repeat, and stay fully
 * inside `[0, width]`; ticks that would break a rule are dropped rather than squeezed.
 */
export function dateTicks(
  scale: ScaleTime<number, number>,
  width: number,
  unit: DateTickUnit,
  timeZone: string,
): PlacedTick[] {
  const [start, end] = scale.domain();
  const maxCount = Math.max(2, Math.floor(width / (estimateTextWidth(SAMPLE_LABEL[unit]) + 24)));
  const candidates = INTERVALS[unit].filter(
    (interval): interval is TimeInterval => interval !== null,
  );
  let raw: Date[] = [];
  for (const interval of candidates) {
    raw = interval.range(start, new Date(end.getTime() + 1));
    if (raw.length <= maxCount) break;
  }
  const placed: PlacedTick[] = [];
  let lastRight = -Infinity;
  let lastLabel = "";
  for (const tick of raw) {
    const position = scale(tick);
    const label = formatDateTick(tick, unit, timeZone);
    const half = estimateTextWidth(label) / 2;
    if (label === lastLabel) continue;
    if (position - half < 0 || position + half > width) continue;
    if (position - half < lastRight + 16) continue;
    placed.push({ value: tick.getTime(), position, label });
    lastRight = position + half;
    lastLabel = label;
  }
  return placed;
}
