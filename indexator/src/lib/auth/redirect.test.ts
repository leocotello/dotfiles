import { describe, expect, it } from "vitest";

import { onboardingPath, safeRedirectPath, signInPath } from "./redirect";

describe("safeRedirectPath", () => {
  it.each([
    ["/", "/"],
    ["/library", "/library"],
    ["/library?tab=saved#top", "/library?tab=saved#top"],
    ["/i/ai-revolution/edit", "/i/ai-revolution/edit"],
    ["/a/../b", "/b"],
  ])("accepts %s", (input, expected) => {
    expect(safeRedirectPath(input)).toBe(expected);
  });

  it.each([
    ["//evil.com", "protocol-relative"],
    ["//evil.com/path", "protocol-relative with path"],
    ["/\\evil.com", "backslash"],
    ["/\\/evil.com", "backslash slash"],
    ["\\\\evil.com", "double backslash"],
    ["https://evil.com", "absolute https"],
    ["http://localhost:3000/x", "absolute same host"],
    ["javascript:alert(1)", "javascript scheme"],
    ["evil.com", "bare host"],
    ["library", "relative without slash"],
    ["", "empty"],
    ["/\tevil", "control character"],
    ["/%0d%0aSet-Cookie:x", "encoded CRLF stays inside the path"],
  ])("rejects or neutralises %s (%s)", (input) => {
    const result = safeRedirectPath(input, "/fallback");
    expect(result === "/fallback" || (result.startsWith("/") && !result.startsWith("//"))).toBe(
      true,
    );
    expect(result).not.toMatch(/^\/\/|^\/\\|^[a-z]+:/i);
  });

  it("falls back for the dangerous inputs specifically", () => {
    for (const input of [
      "//evil.com",
      "/\\evil.com",
      "https://evil.com",
      "javascript:alert(1)",
      "",
      "x",
    ]) {
      expect(safeRedirectPath(input, "/fallback")).toBe("/fallback");
    }
  });

  it("rejects non-strings", () => {
    for (const input of [null, undefined, 42, {}, ["/x"], new URL("https://evil.com")]) {
      expect(safeRedirectPath(input)).toBe("/");
    }
  });

  it("rejects overly long paths", () => {
    expect(safeRedirectPath(`/${"a".repeat(3000)}`, "/f")).toBe("/f");
  });

  it("builds sign-in and onboarding paths", () => {
    expect(signInPath()).toBe("/sign-in");
    expect(signInPath("/")).toBe("/sign-in");
    expect(signInPath("/library?tab=saved")).toBe("/sign-in?next=%2Flibrary%3Ftab%3Dsaved");
    expect(signInPath("//evil.com")).toBe("/sign-in");
    expect(onboardingPath("/explore")).toBe("/onboarding?next=%2Fexplore");
    expect(onboardingPath("https://evil.com")).toBe("/onboarding");
  });
});
