import { NextRequest } from "next/server";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import {
  createPublished,
  members,
  seedIndexFixtures,
  type IndexFixtures,
} from "@/lib/indices/testing";

const session = vi.hoisted(() => ({ user: null as { id: string; plan: "free" } | null }));

vi.mock("@/lib/auth", () => ({ getCurrentUser: async () => session.user }));

import { GET } from "./route";

const HOSTILE_NAME = 'Tech,=HYPERLINK("http://evil.example/"),';

let f: IndexFixtures;
let publicSlug: string;
let privateSlug: string;

function download(slug: string, query = ""): Promise<Response> {
  return GET(new NextRequest(`http://localhost/api/indices/${slug}/csv${query}`), {
    params: Promise.resolve({ slug }),
  });
}

/** The cells of the first line of an RFC 4180 text. */
function firstLineCells(text: string): string[] {
  const cells = [""];
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') {
        cells[cells.length - 1] += '"';
        i += 1;
      } else if (char === '"') quoted = false;
      else cells[cells.length - 1] += char;
    } else if (char === '"') quoted = true;
    else if (char === ",") cells.push("");
    else if (char === "\r" || char === "\n") break;
    else cells[cells.length - 1] += char;
  }
  return cells;
}

beforeAll(async () => {
  f = await seedIndexFixtures();
  const constituents = members(f, ["AAPL.XNAS", "MSFT.XNAS"]);
  publicSlug = (await createPublished(f, f.alice, { name: HOSTILE_NAME, constituents })).slug;
  privateSlug = (
    await createPublished(
      f,
      f.alice,
      { name: "Hidden Export", constituents },
      { visibility: "private" },
    )
  ).slug;
});

beforeEach(() => {
  session.user = null;
});

describe("GET /api/indices/[slug]/csv", () => {
  it("never lets a creator's index name become a formula cell, in either file", async () => {
    for (const query of ["", "?kind=constituents", "?kind=values"]) {
      const response = await download(publicSlug, query);
      expect(response.status, query).toBe(200);
      expect(response.headers.get("Content-Type"), query).toBe("text/csv; charset=utf-8");
      expect(response.headers.get("Cache-Control"), query).toBe("private, no-store");
      expect(response.headers.get("Content-Disposition"), query).toMatch(
        /^attachment; filename="[A-Za-z0-9._-]+\.csv"$/,
      );
      const text = await response.text();
      // The title line is one quoted cell that starts with "# ", not three cells with a formula.
      const cells = firstLineCells(text);
      expect(cells, query).toHaveLength(1);
      expect(cells[0], query).toContain(HOSTILE_NAME);
      expect(cells[0].startsWith("# "), query).toBe(true);
      // Nothing else in the file is user text; no cell there starts with a formula character.
      for (const line of text.split("\r\n").slice(1)) {
        expect(line, query).not.toMatch(/(^|,)"?[=+@]/);
      }
    }
  });

  it("answers 404 for a private index unless the owner asks, and 400 for an unknown kind", async () => {
    expect((await download(privateSlug)).status).toBe(404);
    expect((await download("no-such-index")).status).toBe(404);
    session.user = { id: f.bob, plan: "free" };
    expect((await download(privateSlug)).status).toBe(404);
    session.user = { id: f.alice, plan: "free" };
    const own = await download(privateSlug);
    expect(own.status).toBe(200);
    expect(await own.text()).toMatch(/^# Hidden Export: companies and weights/);
    expect((await download(publicSlug, "?kind=everything")).status).toBe(400);
  });
});
