"use client";

import { useState, useTransition } from "react";
import { Globe, Lock, Mail, MessageCircle, Share2 } from "lucide-react";

import {
  Button,
  CopyButton,
  Input,
  ResponsiveDialog,
  ResponsiveDialogBody,
  ResponsiveDialogContent,
  ResponsiveDialogDescription,
  ResponsiveDialogHeader,
  ResponsiveDialogTitle,
  ResponsiveDialogTrigger,
  toast,
} from "@/components/ui";
import type { IndexStatus, IndexVisibility } from "@/lib/domain/methodology";

import { absoluteIndexUrl, buildShareIntents, buildShareText, type ShareIntent } from "./links";

export interface ShareDialogIndex {
  slug: string;
  name: string;
  tagline?: string | null;
  visibility: IndexVisibility;
  status?: IndexStatus;
}

export interface ShareDialogProps {
  index: ShareDialogIndex;
  /** Absolute URL to share; defaults to `<current origin>/i/<slug>`. */
  url?: string;
  /** The trigger element (rendered `asChild`); defaults to an outline "Share" button. */
  trigger?: React.ReactNode;
  /**
   * Offered as "Make public" when the index is private. Omit it where the viewer cannot change
   * visibility from this place; the dialog then only explains the situation.
   */
  onMakePublic?: () => void | Promise<void>;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

/**
 * Share an index: copy the link, the native share sheet where the browser has one, and
 * prefilled X / LinkedIn / WhatsApp / email links with neutral text (name + tagline, never a
 * return figure). For a private index it says that only the owner can open the link.
 */
export function ShareDialog({
  index,
  url,
  trigger,
  onMakePublic,
  open,
  onOpenChange,
}: ShareDialogProps) {
  return (
    <ResponsiveDialog open={open} onOpenChange={onOpenChange}>
      <ResponsiveDialogTrigger asChild>
        {trigger ?? (
          <Button variant="outline" leadingIcon={<Share2 aria-hidden />}>
            Share
          </Button>
        )}
      </ResponsiveDialogTrigger>
      <ResponsiveDialogContent size="md">
        <ResponsiveDialogHeader>
          <ResponsiveDialogTitle>Share this index</ResponsiveDialogTitle>
          <ResponsiveDialogDescription className="break-words">
            {index.name}
          </ResponsiveDialogDescription>
        </ResponsiveDialogHeader>
        <ResponsiveDialogBody>
          <ShareBody index={index} url={url} onMakePublic={onMakePublic} />
        </ResponsiveDialogBody>
      </ResponsiveDialogContent>
    </ResponsiveDialog>
  );
}

const INTENT_ICONS: Record<ShareIntent["id"], React.ReactNode> = {
  x: (
    <span aria-hidden className="font-semibold">
      𝕏
    </span>
  ),
  linkedin: (
    <span aria-hidden className="text-xs font-bold">
      in
    </span>
  ),
  whatsapp: <MessageCircle aria-hidden />,
  email: <Mail aria-hidden />,
};

/** Mounted only while the dialog is open, i.e. in the browser: `window` is available. */
function ShareBody({
  index,
  url,
  onMakePublic,
}: Pick<ShareDialogProps, "index" | "url" | "onMakePublic">) {
  const link = url ?? absoluteIndexUrl(window.location.origin, index.slug);
  const isPrivate = index.visibility === "private" || index.status === "draft";
  const canNativeShare = typeof navigator.share === "function";
  const [publishing, startPublishing] = useTransition();
  const [madePublic, setMadePublic] = useState(false);
  const intents = buildShareIntents({ url: link, name: index.name, tagline: index.tagline });

  async function nativeShare() {
    try {
      await navigator.share({ title: index.name, text: buildShareText(index), url: link });
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      toast.error("Your browser could not open the share sheet. Copy the link instead.");
    }
  }

  return (
    <div className="flex flex-col gap-5 pb-2">
      {isPrivate && !madePublic ? (
        <div className="flex flex-col gap-3 rounded-lg border border-line bg-sunken p-3">
          <p className="flex gap-2 text-sm text-pretty text-ink-secondary">
            <Lock aria-hidden className="mt-0.5 size-4 shrink-0 text-ink-tertiary" />
            <span>
              This index is {index.status === "draft" ? "a draft" : "private"}. Only you can open
              this link; anyone else will see a page-not-found.
            </span>
          </p>
          {onMakePublic && index.status !== "draft" ? (
            <Button
              variant="secondary"
              size="sm"
              loading={publishing}
              leadingIcon={<Globe aria-hidden />}
              className="self-start"
              onClick={() =>
                startPublishing(async () => {
                  await onMakePublic();
                  setMadePublic(true);
                })
              }
            >
              Make public
            </Button>
          ) : null}
        </div>
      ) : null}

      <div className="flex flex-col gap-2">
        <label htmlFor="share-link" className="text-sm font-medium text-ink">
          Link
        </label>
        <div className="flex gap-2">
          <Input
            id="share-link"
            readOnly
            value={link}
            onFocus={(event) => event.currentTarget.select()}
            className="min-w-0 flex-1"
            inputClassName="text-sm"
          />
          <CopyButton value={link} label="Copy link" copiedLabel="Copied" variant="primary" />
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <p className="text-sm font-medium text-ink">Share to</p>
        <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {canNativeShare ? (
            <li className="col-span-2 sm:col-span-4">
              <Button
                variant="secondary"
                fullWidth
                leadingIcon={<Share2 aria-hidden />}
                onClick={nativeShare}
              >
                More options…
              </Button>
            </li>
          ) : null}
          {intents.map((intent) => (
            <li key={intent.id}>
              <Button asChild variant="outline" fullWidth leadingIcon={INTENT_ICONS[intent.id]}>
                <a
                  href={intent.href}
                  target={intent.id === "email" ? undefined : "_blank"}
                  rel="noopener noreferrer"
                >
                  {intent.label}
                </a>
              </Button>
            </li>
          ))}
        </ul>
        <p className="text-xs text-pretty text-ink-tertiary">
          The message reads: &ldquo;{buildShareText(index)}&rdquo;
        </p>
      </div>
    </div>
  );
}
