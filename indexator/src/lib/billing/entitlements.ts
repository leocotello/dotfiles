import {
  DEFAULT_PLAN,
  FEATURES,
  FEATURE_KEYS,
  PLANS,
  isPlanId,
  type FeatureDefinition,
  type FeatureKey,
  type PlanId,
} from "./plans";

/** Anything with a plan: a full user row, a session user, or nobody (a signed-out visitor). */
export type EntitlementSubject = { plan: PlanId | string } | null | undefined;

function planOf(subject: EntitlementSubject): PlanId {
  return subject && isPlanId(subject.plan) ? subject.plan : DEFAULT_PLAN;
}

/** `true` when `plan` contains features intended for `featurePlan` (itself or through inclusion). */
function planCovers(plan: PlanId, featurePlan: PlanId): boolean {
  return plan === featurePlan || PLANS[plan].includes.includes(featurePlan);
}

/**
 * Whether a plan's feature list contains the feature, i.e. what the plan is *designed* to offer.
 * This describes the plan (for the Plans page); it is not an access check — use `can` for that.
 */
export function planIncludes(plan: PlanId, feature: FeatureKey): boolean {
  return planCovers(plan, FEATURES[feature].plan);
}

/** Every feature a plan is designed to offer, in catalogue order. */
export function planFeatures(plan: PlanId): FeatureKey[] {
  return FEATURE_KEYS.filter((feature) => planIncludes(plan, feature));
}

/** The features a plan adds on top of the plans it includes. */
export function planOwnFeatures(plan: PlanId): FeatureKey[] {
  return FEATURE_KEYS.filter((feature) => FEATURES[feature].plan === plan);
}

/** The lowest plan a feature is intended for. */
export function requiredPlan(feature: FeatureKey): PlanId {
  return FEATURES[feature].plan;
}

/** `true` when the feature is actually restricted to its plan today. No feature is, currently. */
export function isGated(feature: FeatureKey): boolean {
  const definition: FeatureDefinition = FEATURES[feature];
  return definition.enforced;
}

/**
 * The rule behind `can`, for one feature definition and one plan: an unenforced feature is open
 * to everyone, an enforced one requires a plan that covers the feature's plan.
 */
export function isAllowed(definition: FeatureDefinition, plan: PlanId): boolean {
  return !definition.enforced || planCovers(plan, definition.plan);
}

/**
 * The access check: may this user (or signed-out visitor) use the feature?
 *
 * Today this is `true` for every feature and every plan, because no feature is `enforced`.
 * Call it wherever a feature could be gated later (export, compare, advanced analytics…); when a
 * feature's `enforced` flag is flipped in `plans.ts`, every call site starts enforcing the plan.
 */
export function can(subject: EntitlementSubject, feature: FeatureKey): boolean {
  return isAllowed(FEATURES[feature], planOf(subject));
}

/** All access checks at once, e.g. to hand a client component its feature flags. */
export function entitlementsFor(subject: EntitlementSubject): Record<FeatureKey, boolean> {
  const result = {} as Record<FeatureKey, boolean>;
  for (const feature of FEATURE_KEYS) result[feature] = can(subject, feature);
  return result;
}
