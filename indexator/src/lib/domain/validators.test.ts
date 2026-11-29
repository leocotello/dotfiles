import { describe, expect, it } from "vitest";
import type { z } from "zod";

import {
  DEFAULT_USER_PREFERENCES,
  LIMITS,
  PASSWORD_POLICY_HINT,
  bioSchema,
  categorySlugSchema,
  collectionDescriptionSchema,
  collectionNameSchema,
  commentBodySchema,
  displayNameSchema,
  eligibilitySchema,
  emailSchema,
  evidenceSchema,
  indexNameSchema,
  isReservedUsername,
  isoDateSchema,
  mergePreferences,
  newUsernameSchema,
  passwordSchema,
  rationaleSchema,
  resolvePreferences,
  slugSchema,
  tagSchema,
  taglineSchema,
  tagsSchema,
  targetWeightSchema,
  thesisSchema,
  userPreferencesPatchSchema,
  usernameSchema,
  weightingMethodSchema,
} from "./index";

function firstError(schema: z.ZodType, input: unknown): string | undefined {
  const result = schema.safeParse(input);
  return result.success ? undefined : result.error.issues[0]?.message;
}

describe("username", () => {
  it("normalises to lower case", () => {
    expect(usernameSchema.parse("  Marina_Alves ")).toBe("marina_alves");
    expect(usernameSchema.parse("ada_quant")).toBe("ada_quant");
    expect(usernameSchema.parse("abc")).toBe("abc");
    expect(usernameSchema.parse("a".repeat(20))).toBe("a".repeat(20));
  });

  it("rejects bad lengths and characters", () => {
    for (const bad of ["ab", "a".repeat(21), "has space", "dash-ed", "dot.ted", "émile", "", "a@b"]) {
      expect(usernameSchema.safeParse(bad).success, bad).toBe(false);
    }
    expect(firstError(usernameSchema, "x")).toBe(
      "Use 3–20 lowercase letters, numbers or underscores.",
    );
  });

  it("keeps reserved names for the platform while still recognising them", () => {
    expect(usernameSchema.safeParse("indexator").success).toBe(true);
    expect(usernameSchema.safeParse("demo").success).toBe(true);
    expect(newUsernameSchema.safeParse("indexator").success).toBe(false);
    expect(newUsernameSchema.safeParse("Admin").success).toBe(false);
    expect(firstError(newUsernameSchema, "support")).toBe("This username is not available.");
    expect(newUsernameSchema.parse("New_Investor")).toBe("new_investor");
    expect(isReservedUsername("DEMO")).toBe(true);
    expect(isReservedUsername("marina_alves")).toBe(false);
  });
});

describe("email", () => {
  it("trims and lower-cases", () => {
    expect(emailSchema.parse("  Jane.Doe@Example.COM ")).toBe("jane.doe@example.com");
  });

  it("rejects malformed addresses", () => {
    for (const bad of ["", "jane", "jane@", "@example.com", "jane@example", "a b@example.com"]) {
      expect(emailSchema.safeParse(bad).success, bad).toBe(false);
    }
    expect(firstError(emailSchema, "nope")).toBe("Enter a valid email address.");
    expect(emailSchema.safeParse(`${"a".repeat(250)}@example.com`).success).toBe(false);
  });
});

describe("password policy", () => {
  it("accepts long passwords with a letter and a number", () => {
    expect(passwordSchema.parse("correct horse 42")).toBe("correct horse 42");
    expect(passwordSchema.parse("  spaces kept 1  ")).toBe("  spaces kept 1  ");
    expect(passwordSchema.safeParse("пароль-надёжный-7").success).toBe(true);
    expect(passwordSchema.safeParse("a1".repeat(64)).success).toBe(true);
  });

  it("rejects short, over-long and trivially simple passwords", () => {
    expect(firstError(passwordSchema, "short1a")).toBe("Use at least 10 characters.");
    expect(firstError(passwordSchema, "a1".repeat(65))).toBe("Use at most 128 characters.");
    expect(firstError(passwordSchema, "1234567890123")).toBe("Include at least one letter.");
    expect(firstError(passwordSchema, "onlyletters-here")).toBe("Include at least one number.");
    expect(PASSWORD_POLICY_HINT).toContain("10");
  });
});

describe("profile text", () => {
  it("collapses whitespace in display names", () => {
    expect(displayNameSchema.parse("  Dan \n  Okafor ")).toBe("Dan Okafor");
    expect(displayNameSchema.parse("Steel & Steam")).toBe("Steel & Steam");
    expect(firstError(displayNameSchema, "   ")).toBe("Enter a name.");
    expect(displayNameSchema.safeParse("x".repeat(LIMITS.displayNameMax)).success).toBe(true);
    expect(displayNameSchema.safeParse("x".repeat(LIMITS.displayNameMax + 1)).success).toBe(false);
  });

  it("allows an empty bio and caps its length", () => {
    expect(bioSchema.parse("")).toBe("");
    expect(bioSchema.parse("  Line one\r\n\r\n\r\n\r\nLine two  ")).toBe("Line one\n\nLine two");
    expect(bioSchema.safeParse("x".repeat(LIMITS.bioMax + 1)).success).toBe(false);
  });
});

describe("index fields", () => {
  it("limits the name to 60 characters", () => {
    expect(indexNameSchema.parse("  The   Next Generation Index ")).toBe(
      "The Next Generation Index",
    );
    expect(indexNameSchema.parse("AI")).toBe("AI");
    expect(indexNameSchema.safeParse("x".repeat(60)).success).toBe(true);
    expect(indexNameSchema.safeParse("x".repeat(61)).success).toBe(false);
    expect(firstError(indexNameSchema, " ")).toBe("Give your index a name.");
    expect(firstError(indexNameSchema, "x".repeat(61))).toBe("Use at most 60 characters.");
  });

  it("limits the tagline to 160 characters and allows it to be empty", () => {
    expect(taglineSchema.parse("")).toBe("");
    expect(taglineSchema.parse(" One line\nonly ")).toBe("One line only");
    expect(taglineSchema.safeParse("x".repeat(160)).success).toBe(true);
    expect(taglineSchema.safeParse("x".repeat(161)).success).toBe(false);
  });

  it("limits the thesis to 5000 characters and keeps paragraphs", () => {
    expect(thesisSchema.parse("First.\r\n\r\nSecond.\n\n\n\nThird.  ")).toBe(
      "First.\n\nSecond.\n\nThird.",
    );
    expect(thesisSchema.safeParse("x".repeat(5000)).success).toBe(true);
    expect(thesisSchema.safeParse("x".repeat(5001)).success).toBe(false);
  });

  it("validates slugs, including reserved ones", () => {
    expect(slugSchema.parse(" AI-Revolution ")).toBe("ai-revolution");
    expect(firstError(slugSchema, "ab")).toBe("Use at least 3 characters.");
    expect(firstError(slugSchema, "new")).toBe(
      "This address is reserved. Please choose another one.",
    );
    expect(slugSchema.safeParse("has space").success).toBe(false);
  });

  it("normalises tags and removes duplicates", () => {
    expect(tagSchema.parse("#Clean Energy")).toBe("clean-energy");
    expect(tagSchema.parse("AI")).toBe("ai");
    expect(tagSchema.parse("zero_trust")).toBe("zero-trust");
    expect(tagSchema.safeParse("a").success).toBe(false);
    expect(tagSchema.safeParse("c++").success).toBe(false);
    expect(tagsSchema.parse(["AI", "ai", "Semiconductors"])).toEqual(["ai", "semiconductors"]);
    expect(tagsSchema.parse([])).toEqual([]);
    const many = Array.from({ length: LIMITS.tagsMax + 1 }, (_, i) => `tag-${i}`);
    expect(firstError(tagsSchema, many)).toBe(`Use at most ${LIMITS.tagsMax} tags.`);
  });

  it("validates enumerations", () => {
    expect(categorySlugSchema.parse("energy")).toBe("energy");
    expect(firstError(categorySlugSchema, "nope")).toBe("Choose a category.");
    expect(weightingMethodSchema.parse("market_cap")).toBe("market_cap");
    expect(weightingMethodSchema.safeParse("cap").success).toBe(false);
  });

  it("validates dates and weights", () => {
    expect(isoDateSchema.parse("2021-01-04")).toBe("2021-01-04");
    expect(isoDateSchema.safeParse("2021-02-30").success).toBe(false);
    expect(isoDateSchema.safeParse("01/04/2021").success).toBe(false);
    expect(targetWeightSchema.safeParse(0).success).toBe(true);
    expect(targetWeightSchema.safeParse(1).success).toBe(true);
    expect(targetWeightSchema.safeParse(0.125).success).toBe(true);
    expect(targetWeightSchema.safeParse(-0.01).success).toBe(false);
    expect(targetWeightSchema.safeParse(1.01).success).toBe(false);
    expect(targetWeightSchema.safeParse("0.5").success).toBe(false);
    expect(rationaleSchema.parse("  Makes  the chips. ")).toBe("Makes the chips.");
  });
});

describe("evidence and eligibility", () => {
  const evidence = {
    claim: "Lisa Su has been CEO since 2014.",
    sourceUrl: "https://www.amd.com/en/corporate/leadership.html",
    sourceTitle: "AMD leadership",
    checkedOn: "2026-11-29",
  };

  it("accepts a cited claim", () => {
    expect(evidenceSchema.parse(evidence)).toEqual(evidence);
  });

  it("requires a real web source and a valid date", () => {
    expect(evidenceSchema.safeParse({ ...evidence, sourceUrl: "amd.com" }).success).toBe(false);
    expect(evidenceSchema.safeParse({ ...evidence, sourceUrl: "javascript:alert(1)" }).success).toBe(
      false,
    );
    expect(evidenceSchema.safeParse({ ...evidence, sourceUrl: "ftp://amd.com/x" }).success).toBe(
      false,
    );
    expect(evidenceSchema.safeParse({ ...evidence, claim: "  " }).success).toBe(false);
    expect(evidenceSchema.safeParse({ ...evidence, sourceTitle: "" }).success).toBe(false);
    expect(evidenceSchema.safeParse({ ...evidence, checkedOn: "yesterday" }).success).toBe(false);
  });

  it("fills eligibility defaults", () => {
    expect(eligibilitySchema.parse({ criteria: "CEO is a woman.", asOf: "2026-11-29" })).toEqual({
      criteria: "CEO is a woman.",
      evidenceRequired: false,
      asOf: "2026-11-29",
      caveat: null,
    });
    expect(eligibilitySchema.safeParse({ criteria: "", asOf: "2026-11-29" }).success).toBe(false);
  });
});

describe("social text", () => {
  it("limits comments to 2000 characters and rejects empty ones", () => {
    expect(commentBodySchema.parse("  Nice basket!\n\n\n\nWhy no TSMC? ")).toBe(
      "Nice basket!\n\nWhy no TSMC?",
    );
    expect(firstError(commentBodySchema, " \n ")).toBe("Write something first.");
    expect(commentBodySchema.safeParse("x".repeat(2000)).success).toBe(true);
    expect(commentBodySchema.safeParse("x".repeat(2001)).success).toBe(false);
  });

  it("limits collection names to 60 characters", () => {
    expect(collectionNameSchema.parse("  My AI  Thesis ")).toBe("My AI Thesis");
    expect(firstError(collectionNameSchema, "")).toBe("Give your collection a name.");
    expect(collectionNameSchema.safeParse("x".repeat(60)).success).toBe(true);
    expect(collectionNameSchema.safeParse("x".repeat(61)).success).toBe(false);
    expect(collectionDescriptionSchema.parse("")).toBe("");
  });
});

describe("preferences", () => {
  it("defaults to the light theme, total return and USD", () => {
    expect(resolvePreferences(undefined)).toEqual(DEFAULT_USER_PREFERENCES);
    expect(resolvePreferences({})).toEqual(DEFAULT_USER_PREFERENCES);
    expect(DEFAULT_USER_PREFERENCES.theme).toBe("light");
    expect(DEFAULT_USER_PREFERENCES.defaultReturnType).toBe("total");
    expect(DEFAULT_USER_PREFERENCES.displayCurrency).toBe("USD");
    expect(Object.values(DEFAULT_USER_PREFERENCES.notifications).every(Boolean)).toBe(true);
  });

  it("keeps valid stored values and ignores invalid ones", () => {
    const resolved = resolvePreferences({
      theme: "dark",
      defaultReturnType: "sideways",
      displayCurrency: "BRL",
      notifications: { index_liked: false, comment_replied: "no", unknown_type: false },
      somethingOld: 1,
    });
    expect(resolved.theme).toBe("dark");
    expect(resolved.defaultReturnType).toBe("total");
    expect(resolved.displayCurrency).toBe("BRL");
    expect(resolved.notifications.index_liked).toBe(false);
    expect(resolved.notifications.comment_replied).toBe(true);
    expect(Object.keys(resolved.notifications).sort()).toEqual(
      Object.keys(DEFAULT_USER_PREFERENCES.notifications).sort(),
    );
    expect(resolvePreferences("garbage")).toEqual(DEFAULT_USER_PREFERENCES);
    expect(resolvePreferences(null)).toEqual(DEFAULT_USER_PREFERENCES);
    expect(resolvePreferences([1, 2])).toEqual(DEFAULT_USER_PREFERENCES);
  });

  it("does not hand out the shared default object", () => {
    const resolved = resolvePreferences({});
    resolved.notifications.index_liked = false;
    expect(DEFAULT_USER_PREFERENCES.notifications.index_liked).toBe(true);
  });

  it("validates and applies patches", () => {
    const patch = userPreferencesPatchSchema.parse({
      theme: "system",
      notifications: { new_follower: false },
    });
    const merged = mergePreferences({ displayCurrency: "EUR" }, patch);
    expect(merged.theme).toBe("system");
    expect(merged.displayCurrency).toBe("EUR");
    expect(merged.notifications.new_follower).toBe(false);
    expect(merged.notifications.index_liked).toBe(true);

    expect(userPreferencesPatchSchema.safeParse({ theme: "sepia" }).success).toBe(false);
    expect(userPreferencesPatchSchema.safeParse({ displayCurrency: "JPY" }).success).toBe(false);
    expect(userPreferencesPatchSchema.safeParse({ notifications: { nope: true } }).success).toBe(
      false,
    );
    expect(userPreferencesPatchSchema.safeParse({ isAdmin: true }).success).toBe(false);
    expect(mergePreferences({ theme: "dark" }, {})).toEqual({
      ...DEFAULT_USER_PREFERENCES,
      theme: "dark",
    });
  });
});
