import { describe, expect, it } from "vitest";

import { DEFAULT_THEME } from "@/lib/domain/preferences";

import { DEMO_BANNER_STORAGE_KEY, isTheme, THEME_COOKIE, themeInitScript } from "./theme";

/** Runs the inline bootstrap script against a fake browser and returns the attributes it set. */
function runInitScript(options: {
  cookie?: string;
  prefersDark?: boolean;
  storage?: Record<string, string>;
  storageThrows?: boolean;
}): Record<string, string> {
  const attributes: Record<string, string> = {};
  const fakeDocument = {
    cookie: options.cookie ?? "",
    documentElement: {
      setAttribute: (name: string, value: string) => {
        attributes[name] = value;
      },
    },
  };
  const fakeStorage = {
    getItem: (key: string) => {
      if (options.storageThrows) throw new Error("storage unavailable");
      return options.storage?.[key] ?? null;
    },
  };
  const fakeMatchMedia = () => ({ matches: options.prefersDark ?? false });
  new Function("document", "localStorage", "matchMedia", themeInitScript)(
    fakeDocument,
    fakeStorage,
    fakeMatchMedia,
  );
  return attributes;
}

describe("themeInitScript", () => {
  it("applies the default theme when there is no cookie", () => {
    expect(runInitScript({})).toEqual({
      "data-theme": DEFAULT_THEME === "dark" ? "dark" : "light",
      "data-theme-preference": DEFAULT_THEME,
    });
  });

  it("applies an explicit preference from the cookie, among other cookies", () => {
    const attributes = runInitScript({ cookie: `a=1; ${THEME_COOKIE}=dark; b=2` });
    expect(attributes["data-theme"]).toBe("dark");
    expect(attributes["data-theme-preference"]).toBe("dark");
  });

  it("resolves the system preference to the OS colour scheme", () => {
    expect(runInitScript({ cookie: `${THEME_COOKIE}=system`, prefersDark: true })).toMatchObject({
      "data-theme": "dark",
      "data-theme-preference": "system",
    });
    expect(runInitScript({ cookie: `${THEME_COOKIE}=system`, prefersDark: false })).toMatchObject({
      "data-theme": "light",
      "data-theme-preference": "system",
    });
  });

  it("ignores an invalid cookie value", () => {
    const attributes = runInitScript({ cookie: `${THEME_COOKIE}=%22%3E%3Cscript%3E` });
    expect(attributes["data-theme-preference"]).toBe(DEFAULT_THEME);
  });

  it("does not mistake a cookie whose name merely ends in the theme cookie's name", () => {
    const attributes = runInitScript({ cookie: `x${THEME_COOKIE}=dark` });
    expect(attributes["data-theme-preference"]).toBe(DEFAULT_THEME);
  });

  it("restores the collapsed demo-data notice", () => {
    const attributes = runInitScript({ storage: { [DEMO_BANNER_STORAGE_KEY]: "collapsed" } });
    expect(attributes["data-demo-banner"]).toBe("collapsed");
    expect(runInitScript({})["data-demo-banner"]).toBeUndefined();
  });

  it("still applies the theme when storage is unavailable", () => {
    const attributes = runInitScript({ cookie: `${THEME_COOKIE}=dark`, storageThrows: true });
    expect(attributes["data-theme"]).toBe("dark");
  });
});

describe("isTheme", () => {
  it("accepts the three preferences and nothing else", () => {
    expect(["light", "dark", "system"].every(isTheme)).toBe(true);
    expect(isTheme("sepia")).toBe(false);
    expect(isTheme(null)).toBe(false);
  });
});
