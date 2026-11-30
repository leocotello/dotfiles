/**
 * Differential test: the production calculation against a deliberately naive re-implementation
 * of the same methodology.
 *
 * The oracle below shares no code with `series.ts`. It looks every price up from scratch with a
 * linear scan, keeps holdings in plain maps and re-derives everything per day — slow, but short
 * enough to check by reading. Any slip in the fast implementation's cursors, calendar or state
 * handling shows up as a difference on the randomised universes at the bottom.
 */

import { describe, expect, it } from "vitest";

import { computeIndexSeries } from "./series";
import { bars, constituent, fxSeries, randomWalk, seededRandom, weekdays } from "./test-helpers";
import type {
  CompositionSegment,
  ConstituentSeries,
  IndexSpec,
  ISODate,
  RebalanceFrequency,
  WeightingMethod,
} from "./types";

interface OracleResult {
  points: { date: ISODate; pr: number; tr: number }[];
  events: [ISODate, string][];
  weights: Map<string, number>;
}

function lastOnOrBefore<Row extends { date: ISODate }>(rows: readonly Row[], date: ISODate) {
  let found: Row | null = null;
  for (const row of rows) if (row.date <= date) found = row;
  return found;
}

function periodLabel(date: ISODate, frequency: RebalanceFrequency): string {
  const year = date.slice(0, 4);
  const month = Number(date.slice(5, 7));
  if (frequency === "monthly") return date.slice(0, 7);
  if (frequency === "quarterly") return `${year}-Q${Math.ceil(month / 3)}`;
  if (frequency === "semiannual") return `${year}-H${month <= 6 ? 1 : 2}`;
  return year;
}

function oracle(spec: IndexSpec, constituents: ConstituentSeries[]): OracleResult {
  const byId = new Map(constituents.map((item) => [item.id, item]));

  /** Close and adjusted close in the index currency on `date`, forward-filled; null = no price. */
  const priceOn = (id: string, date: ISODate) => {
    const item = byId.get(id);
    if (!item) return null;
    const bar = lastOnOrBefore(item.prices, date);
    if (!bar) return null;
    let rate = 1;
    if (item.currency !== spec.currency) {
      const fx = lastOnOrBefore(item.fx ?? [], date);
      if (!fx) return null;
      rate = fx.rate;
    }
    return { close: bar.close * rate, adj: bar.adjClose * rate };
  };

  const segmentOn = (date: ISODate): CompositionSegment => {
    let chosen = spec.segments[0];
    for (const candidate of spec.segments) if (candidate.effectiveFrom <= date) chosen = candidate;
    return chosen;
  };

  const tradesOn = (id: string, date: ISODate) =>
    (byId.get(id)?.prices.some((bar) => bar.date === date) ?? false) && priceOn(id, date) !== null;

  const members = (segment: CompositionSegment) => segment.members.map((member) => member.id);

  // Index dates. Normally: any date a member of the version in force (by date) trades. While a
  // newer version is waiting to take over, dates on which the outgoing members trade count too,
  // and the takeover happens on the first index date an incoming member has a price.
  const everyDate = [...new Set(constituents.flatMap((item) => item.prices.map((bar) => bar.date)))]
    .filter((date) => date >= spec.startDate)
    .sort();
  const calendar: ISODate[] = [];
  let inForce: CompositionSegment | null = null;
  for (const date of everyDate) {
    const byDate = segmentOn(date);
    const incomingTrades = members(byDate).some((id) => tradesOn(id, date));
    const outgoingTrades =
      inForce !== null && inForce !== byDate && members(inForce).some((id) => tradesOn(id, date));
    if (!incomingTrades && !outgoingTrades) continue;
    calendar.push(date);
    if (members(byDate).some((id) => priceOn(id, date) !== null)) inForce = byDate;
  }

  const targets = (segment: CompositionSegment, ids: string[], date: ISODate): number[] => {
    if (segment.method === "equal") return ids.map(() => 1 / ids.length);
    if (segment.method === "custom") {
      const raw = ids.map(
        (id) => segment.members.find((member) => member.id === id)?.targetWeight ?? 0,
      );
      const sum = raw.reduce((acc, value) => acc + value, 0);
      return raw.map((value) => value / sum);
    }
    const caps = ids.map((id) => (byId.get(id)?.sharesOutstanding ?? 0) * priceOn(id, date)!.close);
    const sum = caps.reduce((acc, value) => acc + value, 0);
    return caps.map((value) => value / sum);
  };

  let unitsPr = new Map<string, number>();
  let unitsTr = new Map<string, number>();
  let current: CompositionSegment | null = null;
  let levelPr = spec.baseValue;
  let levelTr = spec.baseValue;
  const points: OracleResult["points"] = [];
  const events: OracleResult["events"] = [];

  const allocate = (segment: CompositionSegment, date: ISODate) => {
    const ids = segment.members.map((member) => member.id).filter((id) => priceOn(id, date));
    const weights = targets(segment, ids, date);
    unitsPr = new Map(ids.map((id, i) => [id, (levelPr * weights[i]) / priceOn(id, date)!.close]));
    unitsTr = new Map(ids.map((id, i) => [id, (levelTr * weights[i]) / priceOn(id, date)!.adj]));
    current = segment;
  };

  calendar.forEach((date, index) => {
    if (spec.endDate !== undefined && date > spec.endDate) return;
    const segment = segmentOn(date);
    if (current === null) {
      allocate(segment, date);
      events.push([date, "inception"]);
    } else {
      levelPr = [...unitsPr].reduce(
        (sum, [id, units]) => sum + units * priceOn(id, date)!.close,
        0,
      );
      levelTr = [...unitsTr].reduce((sum, [id, units]) => sum + units * priceOn(id, date)!.adj, 0);
      const next = calendar[index + 1];
      const inForceNow: CompositionSegment = current;
      const canTakeOver =
        segment !== inForceNow && members(segment).some((id) => priceOn(id, date) !== null);
      if (canTakeOver) {
        allocate(segment, date);
        events.push([date, "reconstitution"]);
      } else if (inForceNow.rebalance !== "none") {
        if (
          next !== undefined &&
          periodLabel(next, inForceNow.rebalance) !== periodLabel(date, inForceNow.rebalance)
        ) {
          allocate(inForceNow, date);
          events.push([date, "rebalance"]);
        }
      } else {
        const entrants = members(inForceNow).filter(
          (id) => !unitsPr.has(id) && priceOn(id, date) !== null,
        );
        if (entrants.length > 0) {
          const group = members(inForceNow).filter(
            (id) => unitsPr.has(id) || entrants.includes(id),
          );
          const weights = targets(inForceNow, group, date);
          const entering = group.reduce(
            (sum, id, i) => (entrants.includes(id) ? sum + weights[i] : sum),
            0,
          );
          for (const [id, units] of unitsPr) unitsPr.set(id, units * (1 - entering));
          for (const [id, units] of unitsTr) unitsTr.set(id, units * (1 - entering));
          group.forEach((id, i) => {
            if (!entrants.includes(id)) return;
            unitsPr.set(id, (levelPr * weights[i]) / priceOn(id, date)!.close);
            unitsTr.set(id, (levelTr * weights[i]) / priceOn(id, date)!.adj);
          });
          events.push([date, "entry"]);
        }
      }
    }
    points.push({ date, pr: levelPr, tr: levelTr });
  });

  const lastDate = points[points.length - 1]?.date;
  const weights = new Map<string, number>();
  if (lastDate !== undefined) {
    for (const [id, units] of unitsTr)
      weights.set(id, (units * priceOn(id, lastDate)!.adj) / levelTr);
  }
  return { points, events, weights };
}

const CALENDAR = weekdays("2021-01-04", "2023-06-30");
const METHODS: WeightingMethod[] = ["equal", "custom", "market_cap"];
const FREQUENCIES: RebalanceFrequency[] = ["none", "monthly", "quarterly", "semiannual", "annual"];

/** A messy universe: gaps, late listings, a delisting, three currencies, FX that starts late. */
function randomCase(
  seed: number,
  lateTakeover = false,
): { spec: IndexSpec; constituents: ConstituentSeries[] } {
  const random = seededRandom(seed);
  const pick = <T>(items: readonly T[]): T => items[Math.floor(random() * items.length)];
  const dateAt = (share: number) => CALENDAR[Math.floor(share * (CALENDAR.length - 1))];

  const ids = ["S0", "S1", "S2", "S3", "S4", "S5", "S6", "S7"];
  const constituents = ids.map((id, i) => {
    const closes = randomWalk(random, CALENDAR.length, 20 + random() * 400);
    const yieldPerDay = random() < 0.6 ? random() * 0.0002 : 0;
    const listed = i >= 5 ? dateAt(0.15 + random() * 0.5) : CALENDAR[0];
    const delisted = i === 4 ? dateAt(0.7 + random() * 0.2) : "9999-12-31";
    const gapShare = random() * 0.06;
    const visible = closes.map((close, day) =>
      CALENDAR[day] < listed || CALENDAR[day] > delisted || (day > 0 && random() < gapShare)
        ? null
        : close,
    );
    const adjusted = visible.map((close, day) =>
      close === null ? null : close * (1 - yieldPerDay) ** (CALENDAR.length - 1 - day),
    );
    const currency = i % 3 === 1 ? "JPY" : i % 3 === 2 ? "EUR" : "USD";
    const fxFrom = i === 2 ? dateAt(0.1 + random() * 0.2) : CALENDAR[0];
    const rates = randomWalk(random, CALENDAR.length, currency === "JPY" ? 0.009 : 1.1, 0.006).map(
      (rate, day) => (CALENDAR[day] < fxFrom || (day > 0 && random() < 0.03) ? null : rate),
    );
    return constituent(id, bars(CALENDAR, visible, adjusted), {
      currency,
      sharesOutstanding: Math.round(1e8 + random() * 5e9),
      ...(currency === "USD" ? {} : { fx: fxSeries(CALENDAR, rates) }),
    });
  });

  const makeSegment = (effectiveFrom: ISODate): CompositionSegment => {
    const members = ids.filter(() => random() < 0.7);
    const chosen = members.length >= 2 ? members : ids.slice(0, 3);
    return {
      effectiveFrom,
      method: pick(METHODS),
      rebalance: pick(FREQUENCIES),
      members: chosen.map((id) => ({ id, targetWeight: 0.05 + random() })),
    };
  };
  const startDate = lateTakeover ? CALENDAR[0] : dateAt(random() * 0.2);
  const segments = [
    makeSegment(startDate),
    makeSegment(dateAt(0.3 + random() * 0.2)),
    makeSegment(dateAt(0.6 + random() * 0.3)),
  ];
  // The first version always holds S0, which trades from the first day in USD, so every case
  // has an index from its start date.
  if (!segments[0].members.some((member) => member.id === "S0")) {
    segments[0].members.push({ id: "S0", targetWeight: 0.5 });
  }
  if (lateTakeover) {
    // The second version holds only companies that are not listed yet on its effective date,
    // so the first version has to stay in force (and keep its schedule) for a while.
    segments[1] = {
      ...segments[1],
      effectiveFrom: dateAt(0.12),
      members: ["S5", "S6", "S7"].map((id) => ({ id, targetWeight: 0.2 + random() })),
    };
  }
  return {
    spec: { baseValue: 1000, currency: "USD", startDate, segments },
    constituents,
  };
}

describe("computeIndexSeries agrees with a naive re-implementation", () => {
  for (let seed = 1; seed <= 40; seed += 1) {
    it(`random universe #${seed}`, () => {
      const { spec, constituents } = randomCase(seed);
      const expected = oracle(spec, constituents);
      const actual = computeIndexSeries(spec, constituents);

      expect(expected.points.length).toBeGreaterThan(400);
      expect(actual.points.map((point) => point.date)).toEqual(
        expected.points.map((point) => point.date),
      );
      actual.points.forEach((point, index) => {
        expect(Math.abs(point.pr / expected.points[index].pr - 1), point.date).toBeLessThan(1e-9);
        expect(Math.abs(point.tr / expected.points[index].tr - 1), point.date).toBeLessThan(1e-9);
      });
      expect(actual.events.map((event) => [event.date, event.type])).toEqual(expected.events);
      for (const [id, weight] of Object.entries(actual.currentWeights)) {
        expect(Math.abs(weight - (expected.weights.get(id) ?? 0)), id).toBeLessThan(1e-9);
      }
      expect(Object.values(actual.currentWeights).filter((weight) => weight > 0)).toHaveLength(
        expected.weights.size,
      );
    });
  }

  for (let seed = 101; seed <= 112; seed += 1) {
    it(`random universe #${seed} with a version that cannot take over on its effective date`, () => {
      const { spec, constituents } = randomCase(seed, true);
      const expected = oracle(spec, constituents);
      const actual = computeIndexSeries(spec, constituents);

      const takeover = actual.events.find((event) => event.type === "reconstitution");
      expect(takeover).toBeDefined();
      // Weeks after the effective date, not on it.
      expect(takeover!.date > CALENDAR[Math.floor(0.14 * (CALENDAR.length - 1))]).toBe(true);
      expect(actual.points.map((point) => point.date)).toEqual(
        expected.points.map((point) => point.date),
      );
      expect(actual.points[0].date).toBe(CALENDAR[0]);
      actual.points.forEach((point, index) => {
        expect(Math.abs(point.pr / expected.points[index].pr - 1), point.date).toBeLessThan(1e-9);
        expect(Math.abs(point.tr / expected.points[index].tr - 1), point.date).toBeLessThan(1e-9);
      });
      expect(actual.events.map((event) => [event.date, event.type])).toEqual(expected.events);
    });
  }

  it("agrees when the series is cut off with endDate", () => {
    const { spec, constituents } = randomCase(7);
    const cut = { ...spec, endDate: "2022-09-30" };
    const expected = oracle(cut, constituents);
    const actual = computeIndexSeries(cut, constituents);

    expect(actual.points.map((point) => point.date)).toEqual(
      expected.points.map((point) => point.date),
    );
    expect(actual.points[actual.points.length - 1].date).toBe("2022-09-30");
    expect(actual.events.map((event) => [event.date, event.type])).toEqual(expected.events);
    actual.points.forEach((point, index) => {
      expect(Math.abs(point.tr / expected.points[index].tr - 1)).toBeLessThan(1e-9);
    });
  });
});
