import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { prepareDefaultTestDb } from "@/lib/db/testing";
import type { ScheduledRefreshReport } from "@/lib/seed/refresh";

const SECRET = "test-cron-secret-0123456789";

/** The route with `CRON_SECRET` as given (env is parsed when the module is first imported). */
async function loadRoute(secret: string | undefined) {
  vi.resetModules();
  if (secret === undefined) delete process.env.CRON_SECRET;
  else process.env.CRON_SECRET = secret;
  return import("./route");
}

function call(handler: (request: Request) => Promise<Response>, authorization?: string) {
  return handler(
    new Request("http://localhost/api/cron/refresh", {
      method: "POST",
      headers: authorization ? { authorization } : {},
    }),
  );
}

beforeAll(async () => {
  await prepareDefaultTestDb();
});

afterEach(() => {
  delete process.env.CRON_SECRET;
});

describe("/api/cron/refresh", () => {
  it("is disabled while CRON_SECRET is unset", async () => {
    const { GET } = await loadRoute(undefined);
    const response = await call(GET, `Bearer ${SECRET}`);
    expect(response.status).toBe(503);
  });

  it("answers 401 without the right bearer token", async () => {
    const { GET, POST } = await loadRoute(SECRET);
    expect((await call(GET)).status).toBe(401);
    expect((await call(POST, "Bearer wrong")).status).toBe(401);
    expect((await call(POST, SECRET)).status).toBe(401);
  });

  it("runs every step and returns a JSON summary with the right token", async () => {
    const { POST } = await loadRoute(SECRET);
    const response = await call(POST, `Bearer ${SECRET}`);
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    const report = (await response.json()) as ScheduledRefreshReport;
    expect(report.ok).toBe(true);
    expect(report.errors).toEqual([]);
    expect(report.market).toMatchObject({ provider: "demo", skipped: true });
    expect(report.indices).toMatchObject({ failed: [] });
    expect(report.indexOfTheDay).toMatchObject({ slug: null });
    expect(report.housekeeping).toEqual({ expiredSessions: 0, prunedRateLimits: 0 });
  });
});
