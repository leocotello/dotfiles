/**
 * Plan and feature definitions (monetization architecture).
 *
 * NO PAYWALLS EXIST YET: every feature is available to everyone, whatever their plan. The catalogue
 * below records which plan each feature is *intended* for, so the Plans page can describe the
 * roadmap honestly and so gating a feature later is a one-line change: set its `enforced` flag to
 * `true` and `can()` (see `entitlements.ts`) starts requiring the plan.
 *
 * The Plans page prints every label and description under "Free for everyone today", so each one
 * must describe something the app really does now. When a feature grows, extend its description
 * then; never describe what is only planned.
 *
 * Pure constants: safe to import from client code and from the database schema.
 */

export const PLAN_IDS = ["free", "pro", "creator"] as const;

export type PlanId = (typeof PLAN_IDS)[number];

export const DEFAULT_PLAN: PlanId = "free";

export interface FeatureDefinition {
  label: string;
  /** One sentence for the Plans page. */
  description: string;
  /** The lowest plan the feature is intended for. */
  plan: PlanId;
  /**
   * `false` = open to everyone today (the plan above is informational).
   * `true`  = only users whose plan includes the feature may use it.
   */
  enforced: boolean;
}

export const FEATURES = {
  /* ------------------------------------ Free ------------------------------------ */
  create_indices: {
    label: "Create indices",
    description:
      "Turn any idea into an index: pick companies, set weights, publish or keep it private.",
    plan: "free",
    enforced: false,
  },
  follow_indices: {
    label: "Follow indices",
    description: "Follow indices and creators and keep them in your library.",
    plan: "free",
    enforced: false,
  },
  explore_public_indices: {
    label: "Explore public indices",
    description: "Browse, search and filter everything the community has published.",
    plan: "free",
    enforced: false,
  },
  basic_performance_tracking: {
    label: "Basic performance tracking",
    description: "Index level, daily change and returns over standard periods.",
    plan: "free",
    enforced: false,
  },
  sharing: {
    label: "Sharing",
    description: "Public index pages with custom links and preview cards.",
    plan: "free",
    enforced: false,
  },

  /* ------------------------------------- Pro ------------------------------------ */
  advanced_historical_analysis: {
    label: "Advanced historical analysis",
    description: "Volatility, maximum drawdown and returns over periods of up to five years.",
    plan: "pro",
    enforced: false,
  },
  backtesting: {
    label: "Backtesting",
    description:
      "Hypothetical performance from before an index was published, always labelled as a backtest.",
    plan: "pro",
    enforced: false,
  },
  custom_benchmarks: {
    label: "Custom benchmarks",
    description: "Compare an index with the benchmark of your choice.",
    plan: "pro",
    enforced: false,
  },
  advanced_weighting: {
    label: "Advanced weighting methods",
    description: "Set your own weight for every company or weight by market capitalisation.",
    plan: "pro",
    enforced: false,
  },
  portfolio_comparisons: {
    label: "Portfolio comparisons",
    description: "Put several indices side by side on one chart.",
    plan: "pro",
    enforced: false,
  },
  advanced_analytics: {
    label: "Advanced analytics",
    description: "Sector and country exposure, and each company's contribution to the return.",
    plan: "pro",
    enforced: false,
  },
  export: {
    label: "Export",
    description: "Download the composition and daily history of the indices you own as CSV.",
    plan: "pro",
    enforced: false,
  },
  advanced_alerts: {
    label: "Alert preferences",
    description: "Choose, type by type, which activity on your indices and follows notifies you.",
    plan: "pro",
    enforced: false,
  },

  /* ------------------------------- Premium Creator ------------------------------ */
  enhanced_creator_profile: {
    label: "Enhanced creator profile",
    description: "A richer public profile to present your indices and your thinking.",
    plan: "creator",
    enforced: false,
  },
  featured_indices: {
    label: "Featured indices",
    description: "Eligibility for featured placement in discovery.",
    plan: "creator",
    enforced: false,
  },
  audience_analytics: {
    label: "Advanced audience analytics",
    description: "See how many people view, follow, like and save each of your indices.",
    plan: "creator",
    enforced: false,
  },
} as const satisfies Record<string, FeatureDefinition>;

export type FeatureKey = keyof typeof FEATURES;

export const FEATURE_KEYS = Object.keys(FEATURES) as FeatureKey[];

export interface PlanDefinition {
  id: PlanId;
  name: string;
  /** Short positioning line for the Plans page. */
  tagline: string;
  /** Plans whose features this plan also contains. */
  includes: readonly PlanId[];
}

export const PLANS: Record<PlanId, PlanDefinition> = {
  free: {
    id: "free",
    name: "Free",
    tagline: "Everything you need to build, track and share your ideas.",
    includes: [],
  },
  pro: {
    id: "pro",
    name: "Pro",
    tagline: "Deeper analysis for people who want to study their indices.",
    includes: ["free"],
  },
  creator: {
    id: "creator",
    name: "Premium Creator",
    tagline: "Tools for creators who are building an audience.",
    includes: ["free", "pro"],
  },
};

export function isPlanId(value: unknown): value is PlanId {
  return typeof value === "string" && (PLAN_IDS as readonly string[]).includes(value);
}
