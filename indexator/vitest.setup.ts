/**
 * Runs before every test file.
 *
 * Unit tests must never read or write the development database, so `DATABASE_URL` is pointed at
 * a temporary file that is unique to the test file. Nothing is created until a test actually
 * opens the database (see `prepareDefaultTestDb()` in `src/lib/db/testing.ts`); whatever was
 * created is removed again when the file finishes.
 */

import { randomBytes } from "node:crypto";
import { rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { afterAll } from "vitest";

const directory = path.join(
  tmpdir(),
  `indexator-vitest-${process.pid}-${randomBytes(6).toString("hex")}`,
);

process.env.DATABASE_URL = `file:${path.join(directory, "test.db")}`;
delete process.env.DATABASE_AUTH_TOKEN;

afterAll(() => {
  // The singleton in `src/lib/db/client.ts` caches its handle under this key.
  const store = globalThis as unknown as Record<symbol, { client?: { close(): void } } | undefined>;
  const key = Symbol.for("indexator.db");
  store[key]?.client?.close();
  store[key] = undefined;
  rmSync(directory, { recursive: true, force: true });
});
