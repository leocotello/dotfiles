"use client";

import Link from "next/link";
import { LogIn } from "lucide-react";

import { authHref } from "@/components/index/links";
import {
  Button,
  ResponsiveDialog,
  ResponsiveDialogBody,
  ResponsiveDialogContent,
  ResponsiveDialogDescription,
  ResponsiveDialogFooter,
  ResponsiveDialogHeader,
  ResponsiveDialogTitle,
} from "@/components/ui";

export type AuthPromptReason = "follow" | "like" | "save" | "follow-user" | "generic";

const COPY: Record<AuthPromptReason, { title: string; body: string }> = {
  follow: {
    title: "Sign in to follow this index",
    body: "Following keeps an index in your library and lets you know when its creator changes it.",
  },
  like: {
    title: "Sign in to like this index",
    body: "Likes tell creators which ideas people find interesting. You need an account so each person counts once.",
  },
  save: {
    title: "Sign in to save this index",
    body: "Saved indices and collections live in your private library, so they need an account.",
  },
  "follow-user": {
    title: "Sign in to follow this creator",
    body: "Following a creator shows their new indices in your feed and notifications.",
  },
  generic: {
    title: "Sign in to continue",
    body: "This needs an Indexator account. Creating one is free.",
  },
};

function currentPath(): string {
  return `${window.location.pathname}${window.location.search}${window.location.hash}`;
}

export interface AuthPromptProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  reason?: AuthPromptReason;
}

/**
 * Explains why an action needs an account and offers Sign in / Create account, both returning to
 * the current page. Engagement controls open it for signed-out visitors instead of redirecting.
 */
export function AuthPrompt({ open, onOpenChange, reason = "generic" }: AuthPromptProps) {
  const copy = COPY[reason];
  // Only rendered with content while open, which only happens after a click in the browser.
  const next = open ? currentPath() : "/";
  return (
    <ResponsiveDialog open={open} onOpenChange={onOpenChange}>
      <ResponsiveDialogContent size="sm">
        <ResponsiveDialogHeader>
          <ResponsiveDialogTitle>{copy.title}</ResponsiveDialogTitle>
          <ResponsiveDialogDescription>{copy.body}</ResponsiveDialogDescription>
        </ResponsiveDialogHeader>
        <ResponsiveDialogBody>
          <p className="text-sm text-pretty text-ink-tertiary">
            You will come straight back to this page afterwards.
          </p>
        </ResponsiveDialogBody>
        <ResponsiveDialogFooter>
          <Button asChild variant="outline">
            <Link href={authHref("/sign-up", next)}>Create account</Link>
          </Button>
          <Button asChild leadingIcon={<LogIn aria-hidden />}>
            <Link href={authHref("/sign-in", next)}>Sign in</Link>
          </Button>
        </ResponsiveDialogFooter>
      </ResponsiveDialogContent>
    </ResponsiveDialog>
  );
}
