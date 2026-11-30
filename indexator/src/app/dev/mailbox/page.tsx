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
    <p className="text-ink-secondary font-mono text-sm break-words whitespace-pre-wrap">
      {parts.map((part, index) =>
        index % 2 === 1 ? (
          <a key={index} href={part} className="link focus-ring rounded-sm break-all">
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
  await connection();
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
              <header className="border-line flex flex-col gap-1 border-b px-5 py-4">
                <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                  <h2 id={`email-${email.id}`} className="heading-sm text-ink">
                    {email.subject}
                  </h2>
                  <time
                    dateTime={email.createdAt.toISOString()}
                    title={formatDateTime(email.createdAt)}
                    className="text-ink-tertiary text-sm tabular-nums"
                  >
                    {formatRelativeTime(email.createdAt)}
                  </time>
                </div>
                <p className="text-ink-tertiary text-sm break-all">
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
 * 404 unless dev tools are enabled.
 */
export default function DevMailboxPage() {
  if (!devToolsEnabled()) notFound();

  return (
    <div className="bg-paper px-gutter pt-safe pb-safe min-h-dvh">
      <header className="mx-auto flex h-(--topbar-h) w-full max-w-2xl items-center justify-between gap-4">
        <Link
          href="/"
          aria-label="Indexator home"
          className="focus-ring hit-area text-ink -mx-1 inline-flex rounded-md p-1"
        >
          <Logo height={20} title={null} />
        </Link>
        <Badge variant="warning">Developer tool</Badge>
      </header>
      <main id="main" className="mx-auto flex w-full max-w-2xl flex-col gap-6 py-8 lg:py-12">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="flex flex-col gap-2">
            <h1 className="display-md text-ink">Dev mailbox</h1>
            <p className="text-ink-secondary text-pretty">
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
