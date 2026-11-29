import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { localDatabasePath, openDatabase } from "./connection";
import { applyMigrations } from "./migrate";
import { users } from "./schema";
import { createTestDb, prepareDefaultTestDb } from "./testing";

const scratch = mkdtempSync(path.join(tmpdir(), "indexator-connection-test-"));
afterAll(() => rmSync(scratch, { recursive: true, force: true }));

describe("localDatabasePath", () => {
  it("resolves file URLs to absolute paths", () => {
    expect(localDatabasePath("file:./.data/indexator.db")).toBe(
      path.resolve(".data/indexator.db"),
    );
    expect(localDatabasePath("file:app.db")).toBe(path.resolve("app.db"));
    expect(localDatabasePath("file:/var/lib/app.db")).toBe("/var/lib/app.db");
    expect(localDatabasePath("file:///var/lib/app.db")).toBe("/var/lib/app.db");
    expect(localDatabasePath("file://localhost/var/lib/app.db")).toBe("/var/lib/app.db");
    expect(localDatabasePath("file:/var/lib/app.db?mode=rwc")).toBe("/var/lib/app.db");
    expect(localDatabasePath("file:/var/lib/my%20app.db")).toBe("/var/lib/my app.db");
  });

  it("returns null for in-memory and remote databases", () => {
    expect(localDatabasePath(":memory:")).toBeNull();
    expect(localDatabasePath("file::memory:")).toBeNull();
    expect(localDatabasePath("file::memory:?cache=shared")).toBeNull();
    expect(localDatabasePath("libsql://indexator.turso.io")).toBeNull();
    expect(localDatabasePath("https://db.example.com")).toBeNull();
  });
});

describe("openDatabase", () => {
  it("creates missing directories, enables WAL and keeps foreign keys on", async () => {
    const file = path.join(scratch, "nested", "deeper", "app.db");
    const handle = openDatabase({ url: `file:${file}` });
    await handle.ready;
    expect(existsSync(file)).toBe(true);

    const journal = await handle.client.execute("PRAGMA journal_mode");
    expect(journal.rows[0]?.[0]).toBe("wal");
    const foreignKeys = await handle.client.execute("PRAGMA foreign_keys");
    expect(Number(foreignKeys.rows[0]?.[0])).toBe(1);
    const busyTimeout = await handle.client.execute("PRAGMA busy_timeout");
    expect(Number(busyTimeout.rows[0]?.[0])).toBe(5000);
    handle.client.close();
  });

  it("applies the same settings to every pooled connection", async () => {
    const handle = openDatabase({ url: `file:${path.join(scratch, "pool.db")}` });
    await handle.ready;
    // An open transaction holds one connection, so these statements run on another one.
    const transaction = await handle.client.transaction("read");
    try {
      const foreignKeys = await handle.client.execute("PRAGMA foreign_keys");
      expect(Number(foreignKeys.rows[0]?.[0])).toBe(1);
      const busyTimeout = await handle.client.execute("PRAGMA busy_timeout");
      expect(Number(busyTimeout.rows[0]?.[0])).toBe(5000);
    } finally {
      await transaction.rollback();
      handle.client.close();
    }
  });

  it("lets two handles (two processes, in effect) share one file", async () => {
    const url = `file:${path.join(scratch, "shared.db")}`;
    const first = openDatabase({ url });
    await first.ready;
    await applyMigrations(first.db);
    const second = openDatabase({ url });
    await second.ready;

    await first.db.insert(users).values({
      email: "a@example.com",
      username: "writer_a",
      displayName: "A",
    });
    await second.db.insert(users).values({
      email: "b@example.com",
      username: "writer_b",
      displayName: "B",
    });
    const seenByFirst = await first.db.select({ username: users.username }).from(users);
    expect(seenByFirst.map((row) => row.username).sort()).toEqual(["writer_a", "writer_b"]);

    first.client.close();
    second.client.close();
  });

  it("opens an in-memory database without touching the filesystem", async () => {
    const handle = openDatabase({ url: ":memory:" });
    await handle.ready;
    const result = await handle.db.all<{ one: number }>(sql`select 1 as one`);
    expect(result).toEqual([{ one: 1 }]);
    handle.client.close();
  });
});

describe("applyMigrations", () => {
  it("creates the schema once and is idempotent afterwards", async () => {
    const handle = openDatabase({ url: `file:${path.join(scratch, "migrate.db")}` });
    await handle.ready;

    const first = await applyMigrations(handle.db);
    expect(first.applied).toBeGreaterThanOrEqual(1);
    expect(first.total).toBe(first.applied);

    const second = await applyMigrations(handle.db);
    expect(second).toEqual({ applied: 0, total: first.total });

    handle.client.close();
  });

  it("fails clearly when the migrations folder is missing", async () => {
    const handle = openDatabase({ url: `file:${path.join(scratch, "missing.db")}` });
    await expect(applyMigrations(handle.db, path.join(scratch, "no-such-folder"))).rejects.toThrow();
    handle.client.close();
  });
});

describe("test helpers", () => {
  it("createTestDb gives each caller its own migrated database and cleans up", async () => {
    const one = await createTestDb();
    const two = await createTestDb();
    expect(one.url).not.toBe(two.url);

    await one.db.insert(users).values({ email: "x@example.com", username: "only_in_one", displayName: "X" });
    expect(await one.db.$count(users)).toBe(1);
    expect(await two.db.$count(users)).toBe(0);

    const file = localDatabasePath(one.url);
    expect(file && existsSync(file)).toBe(true);
    await one.cleanup();
    await two.cleanup();
    expect(file && existsSync(file)).toBe(false);
  });

  it("prepareDefaultTestDb migrates the singleton, which lives in a temp directory", async () => {
    const db = await prepareDefaultTestDb();
    const { db: singleton } = await import("./index");
    expect(db).toBe(singleton);
    expect(process.env.DATABASE_URL).toContain("indexator-vitest-");
    expect(await db.$count(users)).toBe(0);
    // Idempotent: a second call neither fails nor resets anything.
    await db.insert(users).values({ email: "s@example.com", username: "singleton", displayName: "S" });
    await prepareDefaultTestDb();
    expect(await db.$count(users)).toBe(1);
  });

  it("prepareDefaultTestDb refuses to touch a non-temporary database", async () => {
    const original = process.env.DATABASE_URL;
    try {
      process.env.DATABASE_URL = "file:./.data/indexator.db";
      await expect(prepareDefaultTestDb()).rejects.toThrow(/only works on a temporary database/);
      process.env.DATABASE_URL = "libsql://production.turso.io";
      await expect(prepareDefaultTestDb()).rejects.toThrow(/only works on a temporary database/);
    } finally {
      process.env.DATABASE_URL = original;
    }
  });
});
