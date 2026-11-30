/**
 * The index calculation: a holdings-based price-return and total-return series.
 *
 * At inception and at every rebalance / reconstitution the index is a hypothetical portfolio with
 * `units_i = V × w_i / P_i`; between events `V_t = Σ units_i × P_i,t`. Two portfolios are carried
 * in parallel: one valued at `close` (price return) and one at `adjClose` (total return). Prices
 * are converted into the index currency with that day's FX rate, and both prices and FX rates are
 * forward-filled over gaps. Events happen at the close, so they never move the level of their day.
 *
 * Pure and deterministic: no IO, no clock, inputs are not mutated, O(days × constituents).
 */

import { diffInDays, isValidISODate, periodIndex, toDayNumber } from "./dates";
import { formatNumber, joinList, plural } from "./text";
import { marketCapWeightList } from "./weights";
import type {
  CompositionSegment,
  ComputeIndexSeriesOptions,
  ConstituentSeries,
  EngineWarning,
  FxPoint,
  IndexEvent,
  IndexPoint,
  IndexSeriesResult,
  IndexSpec,
  ISODate,
  PricePoint,
  RebalanceFrequency,
  WeightingMethod,
} from "./types";

/**
 * The longest ordinary market closure in calendar days (e.g. Golden Week, Lunar New Year). A gap
 * up to this long is a holiday, not missing data: it neither counts as a stale price nor as a
 * clamped start date.
 */
export const ORDINARY_CLOSURE_DAYS = 10;

/** Default of `ComputeIndexSeriesOptions.staleAfterDays`. */
export const DEFAULT_STALE_AFTER_DAYS = ORDINARY_CLOSURE_DAYS;

const REBALANCE_ADJECTIVE: Record<Exclude<RebalanceFrequency, "none">, string> = {
  monthly: "monthly",
  quarterly: "quarterly",
  semiannual: "semi-annual",
  annual: "annual",
};

/** Per-constituent working state: cleaned inputs, forward-fill cursors and the two holdings. */
interface Track {
  id: string;
  label: string;
  currency: string;
  prices: readonly PricePoint[];
  /** `null` when the constituent trades in the index currency (rate 1). */
  fx: readonly FxPoint[] | null;
  shares: number | null;
  /** First date on which a price in the index currency exists; `null` = never. */
  availableFrom: ISODate | null;
  /** Foreign-currency constituent without any exchange rate. */
  fxMissing: boolean;

  /** Index of the latest bar / FX point on or before the current date; -1 = none yet. */
  bar: number;
  fxAt: number;
  /** Day number of the latest bar, for the stale-price check. */
  lastBarDay: number;
  /** Converted close and adjusted close on the current date; 0 = no price yet. */
  px: number;
  tx: number;
  /** `tx` on the previous index date. */
  prevTx: number;

  uPr: number;
  uTr: number;
  held: boolean;
  everHeld: boolean;
  /** Member of the composition currently in force. */
  member: boolean;
  /** Member without a price when the composition took effect, not entered yet. */
  waiting: boolean;

  /** Cumulative TR contribution in index points. */
  cum: number;
  cumSeries: number[];
  weightSeries: number[];

  noDataWarned: boolean;
  sharesWarned: boolean;
  staleWarned: boolean;
}

interface Member {
  track: Track;
  /** Positive target fraction; only meaningful for the `custom` method. */
  target: number;
}

interface Segment {
  effectiveFrom: ISODate;
  method: WeightingMethod;
  rebalance: RebalanceFrequency;
  members: Member[];
  tracks: Set<Track>;
}

interface HoldingsChange {
  weights: Record<string, number>;
  /** Late entrants that entered with this change. */
  joined: Track[];
  added: Track[];
  removed: Track[];
}

function isPositive(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

function normalizeCurrency(code: string): string {
  return String(code ?? "")
    .trim()
    .toUpperCase();
}

/**
 * Keeps the usable rows of a dated series, ascending and with one row per date. Inputs are
 * documented as ascending; anything else is repaired here rather than trusted (the later row of a
 * duplicated date wins).
 */
function cleanSeries<Row extends { date: ISODate }>(
  rows: readonly Row[] | null | undefined,
  isUsable: (row: Row) => boolean,
): Row[] {
  const kept: Row[] = [];
  let ascending = true;
  for (const row of rows ?? []) {
    if (!row || !isValidISODate(row.date) || !isUsable(row)) continue;
    if (kept.length > 0 && row.date <= kept[kept.length - 1].date) ascending = false;
    kept.push(row);
  }
  if (ascending) return kept;

  const sorted = kept
    .map((row, index) => ({ row, index }))
    .sort((a, b) =>
      a.row.date < b.row.date ? -1 : a.row.date > b.row.date ? 1 : a.index - b.index,
    );
  const unique: Row[] = [];
  for (const { row } of sorted) {
    if (unique.length > 0 && unique[unique.length - 1].date === row.date) {
      unique[unique.length - 1] = row;
    } else {
      unique.push(row);
    }
  }
  return unique;
}

function createTrack(
  id: string,
  source: ConstituentSeries | undefined,
  indexCurrency: string,
): Track {
  // A bar is only usable when both prices are: the two series must describe the same days.
  const prices = cleanSeries(
    source?.prices,
    (bar) => isPositive(bar.close) && isPositive(bar.adjClose),
  );
  const currency = source ? normalizeCurrency(source.currency) : indexCurrency;
  const foreign = currency !== indexCurrency;
  const fx = foreign ? cleanSeries(source?.fx, (point) => isPositive(point.rate)) : null;

  const shares = source?.sharesOutstanding;

  let availableFrom: ISODate | null = null;
  if (prices.length > 0) {
    if (fx === null) availableFrom = prices[0].date;
    else if (fx.length > 0) {
      availableFrom = fx[0].date > prices[0].date ? fx[0].date : prices[0].date;
    }
  }

  return {
    id,
    label: source?.label?.trim() || id,
    currency,
    prices,
    fx,
    shares: isPositive(shares) ? shares : null,
    availableFrom,
    fxMissing: fx !== null && fx.length === 0,
    bar: -1,
    fxAt: -1,
    lastBarDay: 0,
    px: 0,
    tx: 0,
    prevTx: 0,
    uPr: 0,
    uTr: 0,
    held: false,
    everHeld: false,
    member: false,
    waiting: false,
    cum: 0,
    cumSeries: [],
    weightSeries: [],
    noDataWarned: false,
    sharesWarned: false,
    staleWarned: false,
  };
}

function assertSpec(spec: IndexSpec): void {
  if (!isPositive(spec.baseValue)) {
    throw new RangeError("IndexSpec.baseValue must be a positive, finite number.");
  }
  if (!isValidISODate(spec.startDate)) {
    throw new RangeError(`IndexSpec.startDate is not a valid ISO date: "${spec.startDate}".`);
  }
  if (spec.endDate !== undefined && !isValidISODate(spec.endDate)) {
    throw new RangeError(`IndexSpec.endDate is not a valid ISO date: "${spec.endDate}".`);
  }
  if (!Array.isArray(spec.segments) || spec.segments.length === 0) {
    throw new RangeError("IndexSpec.segments must contain at least one segment.");
  }
  for (const segment of spec.segments) {
    if (!isValidISODate(segment.effectiveFrom)) {
      throw new RangeError(
        `CompositionSegment.effectiveFrom is not a valid ISO date: "${segment.effectiveFrom}".`,
      );
    }
  }
}

function toSegment(source: CompositionSegment, trackOf: (id: string) => Track): Segment {
  const seen = new Set<string>();
  const unique = source.members.filter((member) => {
    if (seen.has(member.id)) return false;
    seen.add(member.id);
    return true;
  });

  // A custom member without a positive target holds nothing. Target weights are validated before
  // a spec reaches the engine; if none is usable, equal weighting keeps the result well defined.
  const weighted = unique.filter((member) => isPositive(member.targetWeight));
  const custom = source.method === "custom" && weighted.length > 0;
  const method: WeightingMethod = source.method === "custom" && !custom ? "equal" : source.method;
  const members = (custom ? weighted : unique).map((member) => ({
    track: trackOf(member.id),
    target: custom ? (member.targetWeight as number) : 0,
  }));

  return {
    effectiveFrom: source.effectiveFrom,
    method,
    rebalance: source.rebalance,
    members,
    tracks: new Set(members.map((member) => member.track)),
  };
}

/**
 * The segments that can ever be in force, ascending: the one in force on the start date (the last
 * with `effectiveFrom <= startDate`, or simply the first) followed by every later one.
 */
function prepareSegments(spec: IndexSpec, trackOf: (id: string) => Track): Segment[] {
  const ordered = spec.segments
    .map((segment, index) => ({ segment, index }))
    .sort((a, b) =>
      a.segment.effectiveFrom < b.segment.effectiveFrom
        ? -1
        : a.segment.effectiveFrom > b.segment.effectiveFrom
          ? 1
          : a.index - b.index,
    );
  let first = 0;
  ordered.forEach(({ segment }, index) => {
    if (segment.effectiveFrom <= spec.startDate) first = index;
  });
  return ordered.slice(first).map(({ segment }) => toSegment(segment, trackOf));
}

function lowerBound(rows: readonly { date: ISODate }[], date: ISODate): number {
  let low = 0;
  let high = rows.length;
  while (low < high) {
    const mid = (low + high) >> 1;
    if (rows[mid].date < date) low = mid + 1;
    else high = mid;
  }
  return low;
}

/**
 * The index calendar: the dates on or after `startDate` on which the index is calculated.
 *
 * A date is an index date when at least one member of the composition in force has a price bar it
 * can be valued with. Around a reconstitution that means: from a new segment's `effectiveFrom`
 * until it actually takes over, a bar of either the outgoing or the incoming members makes an
 * index date, and the takeover happens on the first such date on which an incoming member has a
 * price (so a version whose members have no price yet leaves the previous one in force instead of
 * leaving a hole in the series).
 *
 * The calendar depends on membership and data availability only, never on prices or holdings, so
 * the index date after any date is known in advance (needed to recognise period ends).
 */
function buildCalendar(
  segments: readonly Segment[],
  tracks: readonly Track[],
  startDate: ISODate,
): ISODate[] {
  const candidates = new Set<ISODate>();
  const cursor = new Map<Track, number>();
  for (const track of tracks) {
    if (track.availableFrom === null) continue;
    const from = track.availableFrom > startDate ? track.availableFrom : startDate;
    const first = lowerBound(track.prices, from);
    cursor.set(track, first);
    for (let i = first; i < track.prices.length; i += 1) candidates.add(track.prices[i].date);
  }

  /** Whether the track has a usable bar exactly on `date`; dates are asked for in ascending order. */
  const trades = (track: Track, date: ISODate): boolean => {
    let at = cursor.get(track);
    if (at === undefined) return false;
    while (at < track.prices.length && track.prices[at].date < date) at += 1;
    cursor.set(track, at);
    return at < track.prices.length && track.prices[at].date === date;
  };
  const anyTrades = (segment: Segment, date: ISODate): boolean =>
    segment.members.some(({ track }) => trades(track, date));
  const anyPriced = (segment: Segment, date: ISODate): boolean =>
    segment.members.some(
      ({ track }) => track.availableFrom !== null && track.availableFrom <= date,
    );

  const calendar: ISODate[] = [];
  let active = 0;
  let held = -1;
  for (const date of [...candidates].sort()) {
    while (active + 1 < segments.length && segments[active + 1].effectiveFrom <= date) active += 1;
    const incoming = anyTrades(segments[active], date);
    if (held === active || held === -1) {
      if (!incoming) continue;
      held = active;
    } else {
      const outgoing = anyTrades(segments[held], date);
      if (!incoming && !outgoing) continue;
      if (anyPriced(segments[active], date)) held = active;
    }
    calendar.push(date);
  }
  return calendar;
}

/** Moves the forward-fill cursors of a track to `date` and refreshes its converted prices. */
function advance(track: Track, date: ISODate): void {
  const { prices, fx } = track;
  let moved = false;
  while (track.bar + 1 < prices.length && prices[track.bar + 1].date <= date) {
    track.bar += 1;
    moved = true;
  }
  if (moved) track.lastBarDay = toDayNumber(prices[track.bar].date);

  let rate = 1;
  if (fx !== null) {
    while (track.fxAt + 1 < fx.length && fx[track.fxAt + 1].date <= date) track.fxAt += 1;
    rate = track.fxAt >= 0 ? fx[track.fxAt].rate : 0;
  }
  if (track.bar < 0 || rate <= 0) return;

  const px = prices[track.bar].close * rate;
  const tx = prices[track.bar].adjClose * rate;
  // A product that under- or overflows keeps the previous value: never a zero, NaN or Infinity.
  if (isPositive(px) && isPositive(tx)) {
    track.px = px;
    track.tx = tx;
  }
}

function isPriced(track: Track): boolean {
  return track.px > 0 && track.tx > 0;
}

function emptyResult(warnings: EngineWarning[]): IndexSeriesResult {
  return { points: [], effectiveStart: null, events: [], currentWeights: {}, warnings };
}

/**
 * Computes the price-return and total-return series of an index.
 *
 * **Method** (see the file header and `describeMethodology` for the user-facing wording)
 * - *Calendar.* An index date is any date ≥ `startDate` on which at least one member of the
 *   composition in force has a price bar. The effective start is the first such date; both series
 *   equal `baseValue` on it exactly.
 * - *Prices.* PR uses `close`, TR uses `adjClose`, each multiplied by the FX rate into the index
 *   currency. A missing price or rate is forward-filled from the latest earlier one (which may lie
 *   before `startDate`). No price is ever assumed before a constituent's first bar.
 * - *Weights.* `equal` = 1/n; `custom` = target fractions (rescaled pro rata over the constituents
 *   that have a price); `market_cap` = shares outstanding × converted close on the event date (a
 *   constituent without a share count gets 1/n, see `marketCapWeights`).
 * - *Rebalancing.* At the close of the last index date of each month / quarter / half-year / year
 *   the holdings are reset to the target weights. A date counts as a period end only when a later
 *   index date in a following period is known, so the most recent date never rebalances. `none`
 *   = buy and hold.
 * - *Reconstitution.* On the first index date ≥ a later segment's `effectiveFrom` the holdings are
 *   reset to that segment's members and targets at that day's close (leavers are sold there). If
 *   no member of the new segment has a price yet, the previous one stays in force — schedule
 *   included — until one does.
 * - *Late entrants.* A member without a price when its composition takes effect joins at the first
 *   scheduled rebalance on or after its first price; with `none`, on its first priced date, when
 *   it receives its target weight and the existing holdings are scaled down pro rata. Until then
 *   its weight is spread pro rata over the available members.
 * - *Stale prices.* A held constituent that stops trading keeps its last price and raises
 *   `STALE_PRICE` once the gap exceeds `staleAfterDays`.
 *
 * Constituents not referenced by any segment are ignored; a referenced id that is missing from
 * `constituents` is treated as having no data. Values are never rounded.
 *
 * @throws RangeError when the spec itself is malformed (non-positive `baseValue`, invalid dates,
 *   no segments). Missing or unusable market data never throws: it produces warnings.
 */
export function computeIndexSeries(
  spec: IndexSpec,
  constituents: readonly ConstituentSeries[],
  opts: ComputeIndexSeriesOptions = {},
): IndexSeriesResult {
  assertSpec(spec);
  const indexCurrency = normalizeCurrency(spec.currency);
  const staleAfterDays =
    typeof opts.staleAfterDays === "number" && opts.staleAfterDays >= 0
      ? opts.staleAfterDays
      : DEFAULT_STALE_AFTER_DAYS;
  const withContributions = opts.includeContributions === true;

  const sources = new Map<string, ConstituentSeries>();
  for (const constituent of constituents) {
    if (!sources.has(constituent.id)) sources.set(constituent.id, constituent);
  }
  const tracks: Track[] = [];
  const tracksById = new Map<string, Track>();
  const trackOf = (id: string): Track => {
    let track = tracksById.get(id);
    if (!track) {
      track = createTrack(id, sources.get(id), indexCurrency);
      tracksById.set(id, track);
      tracks.push(track);
    }
    return track;
  };

  const segments = prepareSegments(spec, trackOf);
  const calendar = buildCalendar(segments, tracks, spec.startDate);
  let last = calendar.length - 1;
  if (spec.endDate !== undefined) {
    while (last >= 0 && calendar[last] > spec.endDate) last -= 1;
  }

  const warnings: EngineWarning[] = [];
  const warn = (
    code: EngineWarning["code"],
    message: string,
    track?: Track,
    date?: ISODate,
  ): void => {
    warnings.push({
      code,
      message,
      ...(track ? { securityId: track.id } : {}),
      ...(date ? { date } : {}),
    });
  };
  const warnUnusable = (track: Track, date?: ISODate): void => {
    if (track.noDataWarned) return;
    track.noDataWarned = true;
    if (track.fxMissing) {
      warn(
        "MISSING_FX",
        `${track.label} trades in ${track.currency} and no ${track.currency}/${indexCurrency} exchange rates are available, so it is left out and its weight is spread pro rata over the other constituents.`,
        track,
        date,
      );
    } else {
      warn(
        "NO_DATA",
        `${track.label} has no price data, so it is left out and its weight is spread pro rata over the other constituents.`,
        track,
        date,
      );
    }
  };

  if (last < 0) {
    for (const { track } of segments[0].members) {
      if (track.fxMissing) warnUnusable(track);
    }
    warn(
      "NO_DATA",
      "None of the constituents has price data in the calculation period, so the index cannot be calculated.",
    );
    return emptyResult(warnings);
  }

  const effectiveStart = calendar[0];
  if (diffInDays(spec.startDate, effectiveStart) > ORDINARY_CLOSURE_DAYS) {
    warn(
      "START_CLAMPED",
      `No constituent has a price on ${spec.startDate}. The index starts on ${effectiveStart}, the first date with price data.`,
      undefined,
      effectiveStart,
    );
  }

  const points: IndexPoint[] = [];
  const events: IndexEvent[] = [];
  // The cast keeps the declared type: the variable is reassigned inside `setHoldings`.
  let held = null as Segment | null;
  let active = 0;
  let vPr = spec.baseValue;
  let vTr = spec.baseValue;

  const targetWeights = (segment: Segment, members: readonly Member[], date: ISODate): number[] => {
    switch (segment.method) {
      case "equal":
        return members.map(() => 1 / members.length);
      case "custom": {
        const total = members.reduce((sum, member) => sum + member.target, 0);
        return members.map((member) => member.target / total);
      }
      case "market_cap":
        return marketCapWeightList(
          members.map(({ track }) => {
            if (track.shares !== null) return track.shares * track.px;
            if (!track.sharesWarned) {
              track.sharesWarned = true;
              warn(
                "MISSING_SHARES",
                `Shares outstanding are not available for ${track.label}, so its market capitalisation is unknown. It is given an equal-weight share (1/n) and the rest is split by market capitalisation.`,
                track,
                date,
              );
            }
            return null;
          }),
        );
    }
  };

  /** TR-basis weights of the composition in force; members that are not held have weight 0. */
  const snapshotWeights = (segment: Segment): Record<string, number> => {
    let total = 0;
    for (const { track } of segment.members) if (track.held) total += track.uTr * track.tx;
    const weights: Record<string, number> = {};
    for (const { track } of segment.members) {
      weights[track.id] = track.held ? (track.uTr * track.tx) / total : 0;
    }
    return weights;
  };

  /**
   * Resets both portfolios to the target weights of `segment` over its priced members, at today's
   * prices and today's levels. Used for inception, scheduled rebalances and reconstitutions.
   * Returns `null` (and changes nothing) when no member has a price.
   */
  const setHoldings = (segment: Segment, date: ISODate): HoldingsChange | null => {
    const priced = segment.members.filter(({ track }) => isPriced(track));
    if (priced.length === 0) return null;

    const added: Track[] = [];
    const removed: Track[] = [];
    if (held !== segment) {
      for (const { track } of held?.members ?? []) {
        if (segment.tracks.has(track)) continue;
        removed.push(track);
        if (track.waiting && track.availableFrom !== null) {
          warn(
            "LATE_ENTRY",
            `${track.label} has no ${indexCurrency} price before ${track.availableFrom} and was removed on ${date} before it could join, so it was never part of the index.`,
            track,
            date,
          );
        }
        track.member = false;
        track.waiting = false;
      }
      for (const { track } of segment.members) {
        if (track.member) continue;
        if (held !== null) added.push(track);
        track.member = true;
      }
      held = segment;
    }

    const weights = targetWeights(segment, priced, date);
    for (const track of tracks) {
      track.uPr = 0;
      track.uTr = 0;
      track.held = false;
    }
    const joined: Track[] = [];
    const record: Record<string, number> = {};
    for (const { track } of segment.members) record[track.id] = 0;
    priced.forEach(({ track }, index) => {
      const weight = weights[index];
      track.uPr = (vPr * weight) / track.px;
      track.uTr = (vTr * weight) / track.tx;
      track.held = true;
      track.everHeld = true;
      record[track.id] = weight;
      if (track.waiting) {
        track.waiting = false;
        joined.push(track);
      }
    });
    for (const { track } of segment.members) {
      if (track.held || track.waiting) continue;
      track.waiting = true;
      if (track.availableFrom === null) warnUnusable(track, date);
    }
    return { weights: record, joined, added, removed };
  };

  const warnJoined = (joined: readonly Track[], date: ISODate, how: string): void => {
    for (const track of joined) {
      warn(
        "LATE_ENTRY",
        `${track.label} has no ${indexCurrency} price before ${track.availableFrom}. It joined the index on ${date} ${how}; until then its weight was spread pro rata over the other constituents.`,
        track,
        date,
      );
    }
  };

  /**
   * Buy-and-hold entry of late entrants: each receives its target weight within the group of
   * held + entering members, funded by scaling every existing holding down by the same factor
   * (so the existing holdings keep their drifted proportions).
   */
  const enterLateEntrants = (segment: Segment, date: ISODate): void => {
    const entering = segment.members.filter(({ track }) => track.waiting && isPriced(track));
    if (entering.length === 0) return;
    const group = segment.members.filter(
      ({ track }) => track.held || (track.waiting && isPriced(track)),
    );
    const weights = targetWeights(segment, group, date);
    let enteringWeight = 0;
    group.forEach(({ track }, index) => {
      if (!track.held) enteringWeight += weights[index];
    });
    const keep = 1 - enteringWeight;
    group.forEach(({ track }, index) => {
      if (track.held) {
        track.uPr *= keep;
        track.uTr *= keep;
      } else {
        track.uPr = (vPr * weights[index]) / track.px;
        track.uTr = (vTr * weights[index]) / track.tx;
        track.held = true;
        track.everHeld = true;
        track.waiting = false;
      }
    });
    const labels = entering.map(({ track }) => track.label);
    events.push({
      date,
      type: "entry",
      weights: snapshotWeights(segment),
      note: `${joinList(labels)} joined the index on the first day with a price; the existing holdings were scaled down pro rata.`,
    });
    warnJoined(
      entering.map(({ track }) => track),
      date,
      "(the first day it had a price)",
    );
  };

  for (let k = 0; k <= last; k += 1) {
    const date = calendar[k];
    while (active + 1 < segments.length && segments[active + 1].effectiveFrom <= date) active += 1;
    const segment = segments[active];
    for (const track of tracks) advance(track, date);

    if (held === null) {
      const change = setHoldings(segment, date);
      // Cannot happen (a calendar date has a priced member); never start an index on nothing.
      if (change === null) continue;
      const count = segment.members.filter(({ track }) => track.held).length;
      const waiting = segment.members.length - count;
      events.push({
        date,
        type: "inception",
        weights: change.weights,
        note:
          `Index starts at ${formatNumber(spec.baseValue)} with ${plural(count, "constituent")}.` +
          (waiting > 0 ? ` ${plural(waiting, "constituent")} had no price yet.` : ""),
      });
    } else {
      const current: Segment = held;
      let pr = 0;
      let tr = 0;
      for (const track of tracks) {
        if (!track.held) continue;
        pr += track.uPr * track.px;
        tr += track.uTr * track.tx;
        track.cum += track.uTr * (track.tx - track.prevTx);
      }
      vPr = pr;
      vTr = tr;

      // A newer version takes over as soon as one of its members has a price; until then the
      // version that is held stays in force, schedule included.
      const takeover = segment !== current ? setHoldings(segment, date) : null;
      if (takeover !== null) {
        const added = takeover.added.map((track) => track.label);
        const removed = takeover.removed.map((track) => track.label);
        events.push({
          date,
          type: "reconstitution",
          weights: takeover.weights,
          note:
            "Composition updated." +
            (added.length > 0 ? ` Added: ${joinList(added)}.` : "") +
            (removed.length > 0 ? ` Removed: ${joinList(removed)}.` : "") +
            (added.length + removed.length === 0 ? " Same members, new method or weights." : ""),
        });
        warnJoined(takeover.joined, date, "when the composition was updated");
      } else if (current.rebalance === "none") {
        enterLateEntrants(current, date);
      } else if (
        k + 1 < calendar.length &&
        periodIndex(date, current.rebalance) !== periodIndex(calendar[k + 1], current.rebalance)
      ) {
        const change = setHoldings(current, date);
        if (change !== null) {
          const joined = change.joined.map((track) => track.label);
          events.push({
            date,
            type: "rebalance",
            weights: change.weights,
            note:
              `Scheduled ${REBALANCE_ADJECTIVE[current.rebalance]} rebalance: weights reset to target.` +
              (joined.length > 0 ? ` ${joinList(joined)} joined the index.` : ""),
          });
          warnJoined(change.joined, date, "at the scheduled rebalance");
        }
      }
    }

    points.push({ date, pr: vPr, tr: vTr });
    const dayNumber = toDayNumber(date);
    for (const track of tracks) {
      track.prevTx = track.tx;
      if (track.held && !track.staleWarned && dayNumber - track.lastBarDay > staleAfterDays) {
        track.staleWarned = true;
        const lastBar = track.prices[track.bar].date;
        warn(
          "STALE_PRICE",
          `${track.label} has had no new price for more than ${staleAfterDays} days after ${lastBar}. Its last price is carried forward.`,
          track,
          lastBar,
        );
      }
      if (withContributions) {
        track.cumSeries.push(track.cum);
        track.weightSeries.push(track.held ? (track.uTr * track.tx) / vTr : 0);
      }
    }
  }

  const final: Segment | null = held;
  if (final === null) {
    warn(
      "NO_DATA",
      "None of the constituents has price data in the calculation period, so the index cannot be calculated.",
    );
    return emptyResult(warnings);
  }

  const lastDate = points[points.length - 1].date;
  const pending = segments[active];
  if (pending !== final) {
    for (const { track } of pending.members) {
      if (track.availableFrom === null) warnUnusable(track, lastDate);
    }
    warn(
      "NO_DATA",
      `The composition effective ${pending.effectiveFrom} has not taken over because none of its constituents has a price yet; the previous composition remains in force.`,
      undefined,
      pending.effectiveFrom,
    );
  }
  for (const { track } of final.members) {
    if (!track.waiting || track.availableFrom === null) continue;
    if (track.availableFrom > lastDate) {
      warn(
        "NO_DATA",
        `${track.label} has no ${indexCurrency} price on or before ${lastDate}, so it is not part of the index yet.`,
        track,
        track.availableFrom,
      );
    } else {
      const when =
        final.rebalance === "none" ? "on the next trading day" : "at the next scheduled rebalance";
      warn(
        "LATE_ENTRY",
        `${track.label} has no ${indexCurrency} price before ${track.availableFrom} and joins ${when}. Until then its weight is spread pro rata over the other constituents.`,
        track,
        track.availableFrom,
      );
    }
  }
  if (points.length === 1) {
    warn(
      "SHORT_HISTORY",
      "Only one day of data so far, so no return can be calculated yet.",
      undefined,
      lastDate,
    );
  }

  const result: IndexSeriesResult = {
    points,
    effectiveStart,
    events,
    currentWeights: snapshotWeights(final),
    warnings,
  };
  if (withContributions) {
    const cumulative: Record<string, number[]> = {};
    const weights: Record<string, number[]> = {};
    for (const track of tracks) {
      if (!track.everHeld) continue;
      cumulative[track.id] = track.cumSeries;
      weights[track.id] = track.weightSeries;
    }
    result.contributions = { cumulative, weights };
  }
  return result;
}
