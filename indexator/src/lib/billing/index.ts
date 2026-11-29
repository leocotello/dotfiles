/**
 * Billing: plan definitions and entitlements. Pure; usable on client and server.
 *
 * There are no paywalls. `can(user, feature)` returns `true` for everything today; it exists so
 * call sites are already in place when a feature is gated (flip `enforced` in `plans.ts`).
 *
 * - `PLANS`, `PLAN_IDS`, `PlanId`, `DEFAULT_PLAN`       — free / pro / creator
 * - `FEATURES`, `FEATURE_KEYS`, `FeatureKey`           — the feature catalogue with intended plans
 * - `can(user, feature)`                               — the access check
 * - `entitlementsFor(user)`                            — every access check as a record
 * - `planFeatures(plan)`, `planOwnFeatures(plan)`, `planIncludes(plan, feature)`,
 *   `requiredPlan(feature)`, `isGated(feature)`        — describing plans (Plans page)
 * - `isAllowed(definition, plan)`                      — the gating rule itself (used by `can`)
 */

export * from "./plans";
export * from "./entitlements";
