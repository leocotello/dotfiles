/**
 * Outgoing e-mail behind a transport interface.
 *
 * - `dev`    — stores the message in `outbox_emails` (read it on the dev mailbox page) and logs a
 *              one-line notice. The default; nothing leaves the machine.
 * - `resend` — posts to the Resend HTTP API (`RESEND_API_KEY`), no SDK.
 */

import "server-only";

import { desc } from "drizzle-orm";

import { absoluteUrl, env, type Env } from "@/lib/config/env";
import { db, outboxEmails, type OutboxEmail } from "@/lib/db";
import { withWriteLock } from "@/lib/db/write-lock";

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

export interface MailTransport {
  readonly name: string;
  send(message: MailMessage): Promise<void>;
}

export const devTransport: MailTransport = {
  name: "dev",
  async send(message) {
    await withWriteLock(() =>
      db.insert(outboxEmails).values({
        toEmail: message.to,
        subject: message.subject,
        bodyText: message.text,
        bodyHtml: message.html ?? null,
      }),
    );
    console.info(`[mail:dev] "${message.subject}" to ${message.to} stored in the dev outbox.`);
  },
};

const RESEND_ENDPOINT = "https://api.resend.com/emails";

export function createResendTransport(
  apiKey: string,
  from: string,
  fetchImpl: typeof fetch = fetch,
): MailTransport {
  return {
    name: "resend",
    async send(message) {
      const response = await fetchImpl(RESEND_ENDPOINT, {
        method: "POST",
        headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          from,
          to: [message.to],
          subject: message.subject,
          text: message.text,
          ...(message.html ? { html: message.html } : {}),
        }),
        signal: AbortSignal.timeout(10_000),
      });
      if (!response.ok) {
        const detail = (await response.text().catch(() => "")).slice(0, 300);
        throw new Error(`Resend rejected the e-mail (HTTP ${response.status}): ${detail}`);
      }
    },
  };
}

/** The transport selected by `EMAIL_TRANSPORT`. */
export function getMailTransport(from: Env = env): MailTransport {
  if (from.EMAIL_TRANSPORT === "resend" && from.RESEND_API_KEY) {
    return createResendTransport(from.RESEND_API_KEY, from.EMAIL_FROM);
  }
  return devTransport;
}

export async function sendMail(
  message: MailMessage,
  transport: MailTransport = getMailTransport(),
): Promise<void> {
  await transport.send(message);
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** The password-reset e-mail. `token` is the raw single-use secret. */
export function passwordResetEmail(input: {
  to: string;
  displayName: string;
  token: string;
  expiresInMinutes: number;
}): MailMessage {
  const link = absoluteUrl(`/reset-password/${encodeURIComponent(input.token)}`);
  const text = [
    `Hi ${input.displayName},`,
    "",
    "Someone asked to reset the password of your Indexator account.",
    `Open this link to choose a new password (valid for ${input.expiresInMinutes} minutes, usable once):`,
    "",
    link,
    "",
    "If you did not ask for this, ignore this e-mail; your password stays the same.",
    "",
    "— Indexator",
  ].join("\n");
  const html = [
    `<p>Hi ${escapeHtml(input.displayName)},</p>`,
    "<p>Someone asked to reset the password of your Indexator account.</p>",
    `<p><a href="${escapeHtml(link)}">Choose a new password</a></p>`,
    `<p>The link is valid for ${input.expiresInMinutes} minutes and can be used once. If the button does not work, copy this address into your browser:<br>${escapeHtml(link)}</p>`,
    "<p>If you did not ask for this, ignore this e-mail; your password stays the same.</p>",
    "<p>— Indexator</p>",
  ].join("\n");
  return { to: input.to, subject: "Reset your Indexator password", text, html };
}

/**
 * Developer pages (the dev mailbox) are available outside production, or in production when
 * `ENABLE_DEV_TOOLS=true`.
 */
export function devToolsEnabled(from: Env = env): boolean {
  return from.NODE_ENV !== "production" || from.ENABLE_DEV_TOOLS === true;
}

/**
 * Newest messages of the dev outbox, for the dev mailbox page. Returns nothing while dev tools are
 * disabled, so the page cannot leak reset links in production.
 */
export async function listOutboxEmails(options: { limit?: number } = {}): Promise<OutboxEmail[]> {
  if (!devToolsEnabled()) return [];
  const limit = Math.min(Math.max(options.limit ?? 50, 1), 200);
  return db.select().from(outboxEmails).orderBy(desc(outboxEmails.createdAt)).limit(limit);
}
