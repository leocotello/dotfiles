import { describe, expect, it } from "vitest";

import { FOOTER_LINKS, isCurrentDestination, NAV_DESTINATIONS } from "./nav";

const byHref = (href: string) => {
  const destination = NAV_DESTINATIONS.find((item) => item.href === href);
  if (!destination) throw new Error(`No destination for ${href}`);
  return destination;
};

describe("NAV_DESTINATIONS", () => {
  it("lists the five destinations with Create as the single primary action in the middle", () => {
    expect(NAV_DESTINATIONS.map((item) => item.href)).toEqual([
      "/",
      "/explore",
      "/create",
      "/library",
      "/profile",
    ]);
    expect(NAV_DESTINATIONS.filter((item) => item.primary).map((item) => item.href)).toEqual([
      "/create",
    ]);
  });
});

describe("isCurrentDestination", () => {
  it("matches Home only on the root path", () => {
    expect(isCurrentDestination(byHref("/"), "/")).toBe(true);
    expect(isCurrentDestination(byHref("/"), "/explore")).toBe(false);
  });

  it("matches a destination on its own path and on deeper paths", () => {
    expect(isCurrentDestination(byHref("/explore"), "/explore")).toBe(true);
    expect(isCurrentDestination(byHref("/explore"), "/explore/technology")).toBe(true);
  });

  it("does not match a path that merely starts with the same letters", () => {
    expect(isCurrentDestination(byHref("/explore"), "/explorer")).toBe(false);
    expect(isCurrentDestination(byHref("/library"), "/library-archive")).toBe(false);
  });

  it("counts the extra prefixes of a destination", () => {
    expect(isCurrentDestination(byHref("/profile"), "/settings/privacy")).toBe(true);
  });

  it("does not claim a collection page, which may be someone else's", () => {
    for (const destination of NAV_DESTINATIONS) {
      expect(isCurrentDestination(destination, "/collections/abc123", "demo")).toBe(false);
    }
  });

  it("counts the viewer's own profile as Profile, and nobody else's", () => {
    expect(isCurrentDestination(byHref("/profile"), "/u/demo", "demo")).toBe(true);
    expect(isCurrentDestination(byHref("/profile"), "/u/demo/followers", "demo")).toBe(true);
    expect(isCurrentDestination(byHref("/profile"), "/u/ada_quant", "demo")).toBe(false);
    expect(isCurrentDestination(byHref("/profile"), "/u/demo", null)).toBe(false);
    expect(isCurrentDestination(byHref("/profile"), "/u/demonstrator", "demo")).toBe(false);
  });

  it("has no current destination while the pathname is unknown", () => {
    for (const destination of NAV_DESTINATIONS) {
      expect(isCurrentDestination(destination, null)).toBe(false);
    }
  });
});

describe("FOOTER_LINKS", () => {
  it("links to the disclosure, data and legal pages", () => {
    expect(FOOTER_LINKS.map((link) => link.href)).toEqual(
      expect.arrayContaining([
        "/about/methodology",
        "/about/data",
        "/legal/disclaimer",
        "/legal/terms",
        "/legal/privacy",
        "/plans",
      ]),
    );
  });
});
