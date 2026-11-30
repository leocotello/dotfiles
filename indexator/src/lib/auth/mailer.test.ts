import { describe, expect, it, vi } from "vitest";

import { parseEnv } from "@/lib/config/env";

import { createResendTransport, devToolsEnabled, passwordResetEmail } from "./mailer";

describe("mailer", () => {
  it("enables dev tools outside production or when explicitly allowed", () => {
    expect(devToolsEnabled(parseEnv({ NODE_ENV: "development" }))).toBe(true);
    expect(devToolsEnabled(parseEnv({ NODE_ENV: "production" }))).toBe(false);
    expect(devToolsEnabled(parseEnv({ NODE_ENV: "production", ENABLE_DEV_TOOLS: "true" }))).toBe(
      true,
    );
  });

  it("builds a reset e-mail with an escaped name and an absolute link", () => {
    const mail = passwordResetEmail({
      to: "a@b.example",
      displayName: "<Eve>",
      token: "tok_123",
      expiresInMinutes: 60,
    });
    expect(mail.text).toContain("/reset-password/tok_123");
    expect(mail.text).toMatch(/https?:\/\//);
    expect(mail.html).toContain("&lt;Eve&gt;");
    expect(mail.html).not.toContain("<Eve>");
  });

  it("posts to the Resend API and surfaces failures", async () => {
    const fetchMock = vi.fn(async () => new Response("{}", { status: 200 }));
    const transport = createResendTransport(
      "re_key",
      "Indexator <x@y.example>",
      fetchMock as typeof fetch,
    );
    await transport.send({ to: "a@b.example", subject: "Hi", text: "Body" });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.resend.com/emails");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer re_key");
    expect(JSON.parse(init.body as string)).toMatchObject({
      to: ["a@b.example"],
      subject: "Hi",
      text: "Body",
    });

    const failing = createResendTransport(
      "re_key",
      "x@y.example",
      (async () => new Response("bad", { status: 422 })) as typeof fetch,
    );
    await expect(failing.send({ to: "a@b.example", subject: "Hi", text: "Body" })).rejects.toThrow(
      /422/,
    );
  });
});
