/**
 * Shared zod validators. The same schemas run in client forms (instant feedback) and in server
 * actions (the authoritative check), so limits and messages can never drift apart.
 *
 * Every schema normalises its input (trimming, lower-casing where the stored form is lower-case),
 * so always store the parsed output, not the raw input.
 */

import { z } from "zod";

import { isISODate } from "../utils/dates";
import { checkSlug } from "../utils/slug";
import { BENCHMARK_IDS } from "./benchmarks";
import { CATEGORY_SLUGS } from "./categories";
import { INDEX_COLORS } from "./colors";
import { INDEX_CURRENCIES } from "./currencies";
import { INDEX_ICONS } from "./icons";
import {
  INDEX_STATUSES,
  INDEX_TYPES,
  INDEX_VISIBILITIES,
  PERIOD_KEYS,
  REBALANCE_FREQUENCY_IDS,
  RETURN_TYPE_IDS,
  WEIGHTING_METHOD_IDS,
} from "./methodology";

/** Length limits, exported for character counters and `maxLength` attributes. */
export const LIMITS = {
  usernameMin: 3,
  usernameMax: 20,
  displayNameMax: 50,
  bioMax: 280,
  emailMax: 254,
  passwordMin: 10,
  passwordMax: 128,
  indexNameMin: 2,
  indexNameMax: 60,
  taglineMax: 160,
  thesisMax: 5000,
  tagMin: 2,
  tagMax: 24,
  tagsMax: 8,
  rationaleMax: 400,
  commentMax: 2000,
  collectionNameMax: 60,
  collectionDescriptionMax: 280,
  evidenceClaimMax: 280,
  evidenceSourceTitleMax: 160,
  eligibilityCriteriaMax: 1000,
  eligibilityCaveatMax: 1000,
} as const;

/** Trims and collapses all whitespace (including line breaks) to single spaces. */
function singleLine(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

/** Trims, normalises line endings and limits blank runs to one empty line (paragraph breaks). */
function multiLine(value: string): string {
  return value
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/* ----------------------------------- accounts ---------------------------------- */

export const USERNAME_PATTERN = /^[a-z0-9_]{3,20}$/;

/** Names nobody can register: they would impersonate the platform or collide with routes. */
export const RESERVED_USERNAMES: ReadonlySet<string> = new Set([
  "admin",
  "administrator",
  "anonymous",
  "api",
  "demo",
  "editor",
  "editorial",
  "everyone",
  "help",
  "indexator",
  "indexator_team",
  "me",
  "moderator",
  "null",
  "official",
  "root",
  "settings",
  "staff",
  "support",
  "system",
  "undefined",
  "you",
]);

export function isReservedUsername(username: string): boolean {
  return RESERVED_USERNAMES.has(username.toLowerCase());
}

/** Format of a username (lower-cased first). Use it to look accounts up; seeded names pass it too. */
export const usernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(USERNAME_PATTERN, "Use 3–20 lowercase letters, numbers or underscores.");

/** A username someone may newly claim: valid format and not reserved. */
export const newUsernameSchema = usernameSchema.refine((value) => !isReservedUsername(value), {
  error: "This username is not available.",
});

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(
    z
      .email("Enter a valid email address.")
      .max(LIMITS.emailMax, "This email address is too long."),
  );

export const displayNameSchema = z
  .string()
  .transform(singleLine)
  .pipe(
    z
      .string()
      .min(1, "Enter a name.")
      .max(LIMITS.displayNameMax, `Use at most ${LIMITS.displayNameMax} characters.`),
  );

export const bioSchema = z
  .string()
  .transform(multiLine)
  .pipe(z.string().max(LIMITS.bioMax, `Use at most ${LIMITS.bioMax} characters.`));

/** Shown under password fields. */
export const PASSWORD_POLICY_HINT = `At least ${LIMITS.passwordMin} characters, with a letter and a number.`;

/**
 * Password policy for new passwords: length first (10–128), plus one letter and one digit to rule
 * out the most trivial choices. Not trimmed — spaces are legitimate password characters.
 * Do not use it to validate a sign-in attempt (older or seeded passwords need not match it).
 */
export const passwordSchema = z
  .string()
  .min(LIMITS.passwordMin, `Use at least ${LIMITS.passwordMin} characters.`)
  .max(LIMITS.passwordMax, `Use at most ${LIMITS.passwordMax} characters.`)
  .regex(/\p{L}/u, "Include at least one letter.")
  .regex(/\d/, "Include at least one number.");

/* ------------------------------------ indices ---------------------------------- */

export const indexNameSchema = z
  .string()
  .transform(singleLine)
  .pipe(
    z
      .string()
      .min(LIMITS.indexNameMin, "Give your index a name.")
      .max(LIMITS.indexNameMax, `Use at most ${LIMITS.indexNameMax} characters.`),
  );

/** The short description shown on cards. Optional (may be empty). */
export const taglineSchema = z
  .string()
  .transform(singleLine)
  .pipe(z.string().max(LIMITS.taglineMax, `Use at most ${LIMITS.taglineMax} characters.`));

/** The long-form thesis. Paragraph breaks are kept. Optional (may be empty). */
export const thesisSchema = z
  .string()
  .transform(multiLine)
  .pipe(z.string().max(LIMITS.thesisMax, `Use at most ${LIMITS.thesisMax} characters.`));

/** A custom index address (`/i/<slug>`): format, length and reserved words. */
export const slugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .superRefine((value, ctx) => {
    const result = checkSlug(value);
    if (!result.ok) ctx.addIssue({ code: "custom", message: result.error });
  });

export const TAG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** A tag is stored lower-case and hyphenated (`clean-energy`); spaces are converted for the user. */
export const tagSchema = z
  .string()
  .transform((value) => singleLine(value).toLowerCase().replace(/^#/, "").replace(/[\s_]+/g, "-"))
  .pipe(
    z
      .string()
      .min(LIMITS.tagMin, `Tags need at least ${LIMITS.tagMin} characters.`)
      .max(LIMITS.tagMax, `Tags can have at most ${LIMITS.tagMax} characters.`)
      .regex(TAG_PATTERN, "Tags can only contain letters, numbers and hyphens."),
  );

/** Up to eight tags; duplicates are dropped. */
export const tagsSchema = z
  .array(tagSchema)
  .transform((tags) => [...new Set(tags)])
  .pipe(z.array(z.string()).max(LIMITS.tagsMax, `Use at most ${LIMITS.tagsMax} tags.`));

export const isoDateSchema = z
  .string()
  .refine(isISODate, { error: "Enter a valid date (YYYY-MM-DD)." });

export const categorySlugSchema = z.enum(CATEGORY_SLUGS, { error: "Choose a category." });
export const indexIconSchema = z.enum(INDEX_ICONS);
export const indexColorSchema = z.enum(INDEX_COLORS);
export const indexTypeSchema = z.enum(INDEX_TYPES);
export const indexVisibilitySchema = z.enum(INDEX_VISIBILITIES);
export const indexStatusSchema = z.enum(INDEX_STATUSES);
export const weightingMethodSchema = z.enum(WEIGHTING_METHOD_IDS);
export const rebalanceFrequencySchema = z.enum(REBALANCE_FREQUENCY_IDS);
export const returnTypeSchema = z.enum(RETURN_TYPE_IDS);
export const periodKeySchema = z.enum(PERIOD_KEYS);
export const indexCurrencySchema = z.enum(INDEX_CURRENCIES);
export const benchmarkIdSchema = z.enum(BENCHMARK_IDS);

/** A target weight as a fraction: 0.125 = 12.5%. */
export const targetWeightSchema = z
  .number()
  .min(0, "A weight cannot be negative.")
  .max(1, "A weight cannot exceed 100%.");

/** Why a company belongs in the index. Optional (may be empty). */
export const rationaleSchema = z
  .string()
  .transform(singleLine)
  .pipe(z.string().max(LIMITS.rationaleMax, `Use at most ${LIMITS.rationaleMax} characters.`));

const httpUrlSchema = z.url({
  protocol: /^https?$/,
  hostname: z.regexes.domain,
  error: "Enter a full web address starting with https://",
});

/**
 * The cited source behind a biographical or demographic claim about a constituent
 * (e.g. "CEO is a woman"). Such claims are never inferred: no evidence, no claim.
 */
export const evidenceSchema = z.object({
  claim: z
    .string()
    .transform(singleLine)
    .pipe(z.string().min(1, "State the claim.").max(LIMITS.evidenceClaimMax)),
  sourceUrl: httpUrlSchema,
  sourceTitle: z
    .string()
    .transform(singleLine)
    .pipe(z.string().min(1, "Name the source.").max(LIMITS.evidenceSourceTitleMax)),
  /** The date the source was last checked. */
  checkedOn: isoDateSchema,
});

export type ConstituentEvidence = z.infer<typeof evidenceSchema>;

/**
 * The explicit membership rule of an index, stored in `indices.eligibility`.
 * `evidenceRequired` = every constituent must carry cited evidence for the rule.
 */
export const eligibilitySchema = z.object({
  criteria: z
    .string()
    .transform(multiLine)
    .pipe(z.string().min(1, "Describe the rule.").max(LIMITS.eligibilityCriteriaMax)),
  evidenceRequired: z.boolean().default(false),
  /** The date the membership was last verified against the rule. */
  asOf: isoDateSchema,
  caveat: z
    .string()
    .transform(multiLine)
    .pipe(z.string().max(LIMITS.eligibilityCaveatMax))
    .nullable()
    .default(null),
});

export type IndexEligibility = z.infer<typeof eligibilitySchema>;

/* ------------------------------------- social ---------------------------------- */

export const commentBodySchema = z
  .string()
  .transform(multiLine)
  .pipe(
    z
      .string()
      .min(1, "Write something first.")
      .max(LIMITS.commentMax, `Use at most ${LIMITS.commentMax} characters.`),
  );

export const collectionNameSchema = z
  .string()
  .transform(singleLine)
  .pipe(
    z
      .string()
      .min(1, "Give your collection a name.")
      .max(LIMITS.collectionNameMax, `Use at most ${LIMITS.collectionNameMax} characters.`),
  );

export const collectionDescriptionSchema = z
  .string()
  .transform(multiLine)
  .pipe(
    z
      .string()
      .max(
        LIMITS.collectionDescriptionMax,
        `Use at most ${LIMITS.collectionDescriptionMax} characters.`,
      ),
  );
