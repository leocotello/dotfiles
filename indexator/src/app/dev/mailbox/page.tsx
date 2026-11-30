import { Fragment, Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Inbox, RefreshCw } from "lucide-react";

import { Logo } from "@/components/brand/logo";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { SkeletonCard } from "@/components/ui/skeleton";
import { devToolsEnabled, listOutboxEmails } from "@/lib/auth";
import { formatDateTime, formatRelativeTime } from "@/lib/utils/format";

export const metadata: Metadata = {
  title: "Dev mailbox",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

const URL_PATTERN = /(https?:\/\/[^\s<>"')]+)/g;

/** Plain-text e-mail body with its links made clickable. */
function LinkifiedText({ text }: { text: string }) {
  const parts = text.split(URL_PATTERN);
  return (
    <p className="font-mono text-sm break-words whitespace-pre-wrap text-ink-secondary">
      {parts.map((part, index) =>
        index % 2 === 1 ? (
          <a key={index} href={part} className="link rounded-sm break-all focus-ring">
            {part}
          </a>
        ) : (
          <Fragment key={index}>{part}</Fragment>
        ),
      )}
    </p>
  );
}

async function Outbox() {
  const emails = await listOutboxEmails({ limit: 50 });

  if (emails.length === 0) {
    return (
      <EmptyState
        framed
        icon={<Inbox />}
        title="No emails yet"
        body="Messages the app sends — like password reset links — appear here while there is no real mail service."
        action={
          <Button asChild variant="outline">
            <Link href="/forgot-password">Request a password reset</Link>
          </Button>
        }
      />
    );
  }

  return (
    <ol className="flex flex-col gap-4" aria-label="Sent emails, newest first">
      {emails.map((email) => (
        <li key={email.id}>
          <Card padding="none" asChild>
            <article aria-labelledby={`email-${email.id}`}>
              <header className="flex flex-col gap-1 border-b border-line px-5 py-4">
                <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                  <h2 id={`email-${email.id}`} className="heading-sm text-ink">
                    {email.subject}
                  </h2>
                  <time
                    dateTime={email.createdAt.toISOString()}
                    title={formatDateTime(email.createdAt)}
                    className="text-sm text-ink-tertiary tabular-nums"
                  >
                    {formatRelativeTime(email.createdAt)}
                  </time>
                </div>
                <p className="text-sm break-all text-ink-tertiary">
                  To <span className="text-ink-secondary">{email.toEmail}</span>
                </p>
              </header>
              <div className="px-5 py-4">
                <LinkifiedText text={email.bodyText} />
              </div>
            </article>
          </Card>
        </li>
      ))}
    </ol>
  );
}

/**
 * The dev e-mail outbox, so password recovery can be tried without SMTP. Not linked from the app;
 * 404 unless dev tools are enabled. Everything, the gate included, runs at request time: the
 * static shell is empty, so a build made with dev tools on never serves the page with them off
 * (the proxy also answers 404 for `/dev/*` then).
 */
export default function DevMailboxPage() {
  return (
    <Suspense fallback={null}>
      <Mailbox />
    </Suspense>
  );
}

async function Mailbox() {
  await connection();
  if (!devToolsEnabled()) notFound();

  return (
    <div className="min-h-dvh bg-paper px-gutter pt-safe pb-safe">
      <header className="mx-auto flex h-(--topbar-h) w-full max-w-2xl items-center justify-between gap-4">
        <Link
          href="/"
          aria-label="Indexator home"
          className="hit-area -mx-1 inline-flex rounded-md p-1 text-ink focus-ring"
        >
          <Logo height={20} title={null} />
        </Link>
        <Badge variant="warning">Developer tool</Badge>
      </header>
      <main id="main" className="mx-auto flex w-full max-w-2xl flex-col gap-6 py-8 lg:py-12">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="flex flex-col gap-2">
            <h1 className="display-md text-ink">Dev mailbox</h1>
            <p className="text-pretty text-ink-secondary">
              Emails captured by the development mail transport, newest first.
            </p>
          </div>
          <Button asChild variant="outline" size="sm" leadingIcon={<RefreshCw aria-hidden />}>
            <a href="/dev/mailbox">Refresh</a>
          </Button>
        </div>
        <Suspense
          fallback={
            <div className="flex flex-col gap-4">
              <SkeletonCard />
              <SkeletonCard />
            </div>
          }
        >
          <Outbox />
        </Suspense>
      </main>
    </div>
  );
}
