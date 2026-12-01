import { describe, expect, it } from "vitest";

import {
  DEFAULT_PLAN,
  FEATURES,
  FEATURE_KEYS,
  PLANS,
  PLAN_IDS,
  can,
  entitlementsFor,
  isAllowed,
  isGated,
  isPlanId,
  planFeatures,
  planIncludes,
  planOwnFeatures,
  requiredPlan,
  type FeatureDefinition,
  type FeatureKey,
} from "./index";

const everyone = [
  null,
  undefined,
  { plan: "free" },
  { plan: "pro" },
  { plan: "creator" },
  { plan: "not-a-plan" },
] as const;

describe("plans", () => {
  it("defines free, pro and creator", () => {
    expect(PLAN_IDS).toEqual(["free", "pro", "creator"]);
    expect(DEFAULT_PLAN).toBe("free");
    expect(PLANS.free.name).toBe("Free");
    expect(PLANS.pro.name).toBe("Pro");
    expect(PLANS.creator.name).toBe("Premium Creator");
    for (const id of PLAN_IDS) {
      expect(PLANS[id].id).toBe(id);
      expect(PLANS[id].tagline.length).toBeGreaterThan(0);
    }
    expect(isPlanId("pro")).toBe(true);
    expect(isPlanId("enterprise")).toBe(false);
  });

  it("lists the features of the monetization spec under the right plan", () => {
    const labels = (plan: "free" | "pro" | "creator") =>
      planOwnFeatures(plan).map((feature) => FEATURES[feature].label);

    expect(labels("free")).toEqual([
      "Create indices",
      "Follow indices",
      "Explore public indices",
      "Basic performance tracking",
      "Sharing",
    ]);
    expect(labels("pro")).toEqual([
      "Advanced historical analysis",
      "Backtesting",
      "Custom benchmarks",
      "Advanced weighting methods",
      "Portfolio comparisons",
      "Advanced analytics",
      "Export",
      "Alert preferences",
    ]);
    expect(labels("creator")).toEqual([
      "Enhanced creator profile",
      "Featured indices",
      "Advanced audience analytics",
    ]);
    expect(FEATURE_KEYS).toHaveLength(16);
  });

  it("describes only what the app does today (the page labels all of it as available)", () => {
    const copy = FEATURE_KEYS.map(
      (key) => `${FEATURES[key].label} ${FEATURES[key].description}`,
    ).join("\n");
    for (const claim of [/best and worst days/i, /additional weighting/i, /finer-grained/i]) {
      expect(copy).not.toMatch(claim);
    }
    expect(FEATURES.export.description).toMatch(/indices you own/);
  });

  it("stacks plans: pro contains free, creator contains both", () => {
    expect(planFeatures("free")).toEqual(planOwnFeatures("free"));
    expect(planFeatures("pro")).toHaveLength(13);
    expect(planFeatures("creator")).toEqual(FEATURE_KEYS);
    expect(planIncludes("free", "export")).toBe(false);
    expect(planIncludes("pro", "export")).toBe(true);
    expect(planIncludes("creator", "export")).toBe(true);
    expect(planIncludes("pro", "audience_analytics")).toBe(false);
    expect(planIncludes("creator", "create_indices")).toBe(true);
    expect(requiredPlan("backtesting")).toBe("pro");
    expect(requiredPlan("sharing")).toBe("free");
    expect(requiredPlan("featured_indices")).toBe("creator");
  });

  it("describes every feature", () => {
    for (const feature of FEATURE_KEYS) {
      expect(FEATURES[feature].description.length, feature).toBeGreaterThan(20);
      expect(isPlanId(FEATURES[feature].plan), feature).toBe(true);
    }
  });
});

describe("can — today there are no paywalls", () => {
  it("has no gated feature", () => {
    for (const feature of FEATURE_KEYS) {
      expect(isGated(feature), feature).toBe(false);
      expect(FEATURES[feature].enforced, feature).toBe(false);
    }
  });

  it("grants every feature to every user on every plan, and to visitors", () => {
    for (const subject of everyone) {
      for (const feature of FEATURE_KEYS) {
        expect(can(subject, feature), `${JSON.stringify(subject)} / ${feature}`).toBe(true);
      }
    }
  });

  it("reports the same through entitlementsFor", () => {
    const entitlements = entitlementsFor({ plan: "free" });
    expect(Object.keys(entitlements).sort()).toEqual([...FEATURE_KEYS].sort());
    expect(Object.values(entitlements).every(Boolean)).toBe(true);
  });
});

describe("isAllowed — gating is one flag away", () => {
  const gated = (feature: FeatureKey): FeatureDefinition => ({
    ...FEATURES[feature],
    enforced: true,
  });

  it("keeps an unenforced feature open to everyone", () => {
    for (const plan of PLAN_IDS) expect(isAllowed(FEATURES.export, plan)).toBe(true);
  });

  it("restricts an enforced pro feature to pro and creator", () => {
    expect(isAllowed(gated("export"), "free")).toBe(false);
    expect(isAllowed(gated("export"), "pro")).toBe(true);
    expect(isAllowed(gated("export"), "creator")).toBe(true);
  });

  it("restricts an enforced creator feature to creator", () => {
    expect(isAllowed(gated("audience_analytics"), "free")).toBe(false);
    expect(isAllowed(gated("audience_analytics"), "pro")).toBe(false);
    expect(isAllowed(gated("audience_analytics"), "creator")).toBe(true);
  });

  it("keeps an enforced free feature available on every plan", () => {
    for (const plan of PLAN_IDS) expect(isAllowed(gated("create_indices"), plan)).toBe(true);
  });
});
