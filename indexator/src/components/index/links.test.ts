import { describe, expect, it } from "vitest";

import { formatRelativeTime } from "../social/time";

import {
  absoluteIndexUrl,
  authHref,
  buildShareIntents,
  buildShareText,
  includesBacktest,
  indexHref,
} from "./links";

describe("indexHref", () => {
  it("links published indices to their page and drafts to the builder", () => {
    expect(indexHref({ id: "a1", slug: "robotics", status: "published" })).toBe("/i/robotics");
    expect(indexHref({ id: "a1", slug: "robotics", status: "draft" })).toBe("/create?draft=a1");
  });
});

describe("absoluteIndexUrl", () => {
  it("joins origin and slug without a double slash", () => {
    expect(absoluteIndexUrl("https://x.test/", "ai")).toBe("https://x.test/i/ai");
  });
});

describe("authHref", () => {
  it("carries a safe next path", () => {
    expect(authHref("/sign-in", "/i/ai?period=1Y")).toBe("/sign-in?next=%2Fi%2Fai%3Fperiod%3D1Y");
    expect(authHref("/sign-up", "/")).toBe("/sign-up");
  });
  it("drops an off-site next", () => {
    expect(authHref("/sign-in", "https://evil.test")).toBe("/sign-in");
    expect(authHref("/sign-in", "//evil.test")).toBe("/sign-in");
  });
});

describe("buildShareText", () => {
  it("uses name and tagline only", () => {
    expect(buildShareText({ name: "Robotics", tagline: "  Machines   that move " })).toBe(
      "Robotics: Machines that move",
    );
  });
  it("falls back to a neutral description", () => {
    expect(buildShareText({ name: "Robotics", tagline: "" })).toBe(
      "Robotics, a thematic stock index on Indexator",
    );
  });
  it("shortens long taglines", () => {
    const text = buildShareText({ name: "A", tagline: "x".repeat(300) });
    expect(text.length).toBeLessThanOrEqual(143);
    expect(text.endsWith("…")).toBe(true);
  });
  it("never adds performance language", () => {
    expect(buildShareText({ name: "A", tagline: "B" })).not.toMatch(/%|return|gain|invest/i);
  });
});

describe("buildShareIntents", () => {
  const intents = buildShareIntents({
    url: "https://x.test/i/ai",
    name: "AI & Co",
    tagline: "Builders",
  });
  it("returns the four networks with encoded text and url", () => {
    expect(intents.map((intent) => intent.id)).toEqual(["x", "linkedin", "whatsapp", "email"]);
    expect(intents[0].href).toContain("text=AI%20%26%20Co%3A%20Builders");
    expect(intents[0].href).toContain("url=https%3A%2F%2Fx.test%2Fi%2Fai");
    expect(intents[2].href).toContain("Builders%20https%3A%2F%2Fx.test%2Fi%2Fai");
    expect(intents[3].href.startsWith("mailto:?subject=AI%20%26%20Co%20on%20Indexator")).toBe(true);
  });
});

describe("includesBacktest", () => {
  const stats = {} as never;
  it("is false without a track record", () => {
    expect(includesBacktest({ stats: null, liveFrom: null, effectiveStart: null })).toBe(false);
  });
  it("is true for drafts and history before publication", () => {
    expect(includesBacktest({ stats, liveFrom: null, effectiveStart: "2021-01-04" })).toBe(true);
    expect(includesBacktest({ stats, liveFrom: "2026-11-01", effectiveStart: "2021-01-04" })).toBe(
      true,
    );
  });
  it("is false for an all-live history", () => {
    expect(includesBacktest({ stats, liveFrom: "2026-11-01", effectiveStart: "2026-11-01" })).toBe(
      false,
    );
  });
});

describe("formatRelativeTime", () => {
  const now = new Date("2026-11-30T12:00:00Z");
  const ago = (ms: number) => formatRelativeTime(new Date(now.getTime() - ms), now);
  it("steps from seconds to dates", () => {
    expect(ago(10_000)).toBe("just now");
    expect(ago(5 * 60_000)).toBe("5 min ago");
    expect(ago(3 * 3_600_000)).toBe("3 h ago");
    expect(ago(2 * 86_400_000)).toBe("2 d ago");
    expect(ago(30 * 86_400_000)).toBe("Oct 31, 2026");
  });
});
