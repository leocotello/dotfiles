import { describe, expect, it } from "vitest";

import {
  RESERVED_SLUGS,
  SLUG_MAX_LENGTH,
  checkSlug,
  isReservedSlug,
  isValidSlug,
  slugify,
  suggestSlug,
  withSlugSuffix,
} from "./slug";

describe("slugify", () => {
  it("lower-cases and hyphenates", () => {
    expect(slugify("The AI Revolution Index")).toBe("the-ai-revolution-index");
    expect(slugify("  Future   of  Energy  ")).toBe("future-of-energy");
    expect(slugify("Space_Economy/2030")).toBe("space-economy-2030");
  });

  it("folds accents, drops apostrophes and spells out ampersands", () => {
    expect(slugify("Brazil's Hidden Champions")).toBe("brazils-hidden-champions");
    expect(slugify("Defense & Aerospace")).toBe("defense-and-aerospace");
    expect(slugify("Ações Brasileiras – Índice")).toBe("acoes-brasileiras-indice");
    expect(slugify("Crème de la Crème")).toBe("creme-de-la-creme");
    expect(slugify("Women’s Leadership")).toBe("womens-leadership");
  });

  it("never starts or ends with a hyphen", () => {
    expect(slugify("--Hello, World!--")).toBe("hello-world");
    expect(slugify("!!!")).toBe("");
    expect(slugify("日本株")).toBe("");
  });

  it("cuts to the maximum length without leaving a trailing hyphen", () => {
    expect(slugify("a".repeat(59) + " bcd efg")).toBe("a".repeat(59));
    expect(slugify("a".repeat(58) + " bcd efg")).toBe("a".repeat(58) + "-b");
    expect(slugify("x".repeat(100))).toHaveLength(SLUG_MAX_LENGTH);
    expect(slugify("hello world", 6)).toBe("hello");
  });
});

describe("validation", () => {
  it("accepts well-formed slugs", () => {
    for (const slug of ["abc", "ai-revolution", "top-10-2026", "a1b", "x".repeat(60)]) {
      expect(isValidSlug(slug), slug).toBe(true);
      expect(checkSlug(slug)).toEqual({ ok: true, slug });
    }
  });

  it("rejects bad length and bad characters with a helpful message", () => {
    expect(isValidSlug("ab")).toBe(false);
    expect(isValidSlug("x".repeat(61))).toBe(false);
    for (const slug of ["Has-Caps", "under_score", "double--hyphen", "-lead", "trail-", "sp ace", "ünï"]) {
      expect(isValidSlug(slug), slug).toBe(false);
    }
    expect(checkSlug("ab")).toEqual({ ok: false, error: "Use at least 3 characters." });
    expect(checkSlug("x".repeat(61))).toEqual({ ok: false, error: "Use at most 60 characters." });
    const badFormat = checkSlug("Not Valid");
    expect(badFormat.ok).toBe(false);
  });

  it("rejects reserved slugs", () => {
    for (const slug of ["new", "edit", "create", "api", "indexator", "settings", "opengraph-image"]) {
      expect(isReservedSlug(slug), slug).toBe(true);
      expect(isValidSlug(slug), slug).toBe(true);
      expect(checkSlug(slug).ok, slug).toBe(false);
    }
    expect(isReservedSlug("ai-revolution")).toBe(false);
  });

  it("only reserves slugs that are otherwise valid", () => {
    for (const slug of RESERVED_SLUGS) expect(isValidSlug(slug), slug).toBe(true);
  });
});

describe("withSlugSuffix", () => {
  it("appends a suffix", () => {
    expect(withSlugSuffix("my-index", 2)).toBe("my-index-2");
    expect(withSlugSuffix("my-index", "k3f")).toBe("my-index-k3f");
  });

  it("trims the base so the result still fits", () => {
    const result = withSlugSuffix("x".repeat(60), 12);
    expect(result).toHaveLength(SLUG_MAX_LENGTH);
    expect(result.endsWith("-12")).toBe(true);
    expect(isValidSlug(result)).toBe(true);
    expect(withSlugSuffix("a".repeat(56) + "-bcd", 7)).toBe("a".repeat(56) + "-b-7");
  });
});

describe("suggestSlug", () => {
  it("uses the name when it makes a valid slug", () => {
    expect(suggestSlug("The Next Generation Index", "k3f9")).toBe("the-next-generation-index");
  });

  it("falls back to a suffix for short, reserved or non-Latin names", () => {
    expect(suggestSlug("AI", "k3f9")).toBe("ai-k3f9");
    expect(suggestSlug("New", "k3f9")).toBe("new-k3f9");
    expect(suggestSlug("日本株", "k3f9")).toBe("index-k3f9");
    expect(suggestSlug("", "")).toBe("index-x");
  });

  it("always returns a valid, unreserved slug", () => {
    const names = ["", "a", "AI", "new", "Sign", "é", "!!!", "x".repeat(200), "Edit", "index"];
    const suffixes = ["", "up", "in", "k3f9", "-", "x".repeat(50)];
    for (const name of names) {
      for (const suffix of suffixes) {
        const slug = suggestSlug(name, suffix);
        expect(checkSlug(slug), `${name} / ${suffix} → ${slug}`).toEqual({ ok: true, slug });
      }
    }
  });
});
