/**
 * Pure URL and text helpers of the index kit. Safe on the client and the server.
 */

import { safeRedirectPath } from "@/lib/auth/redirect";
import type { IndexCardData } from "@/lib/indices/types";

type IndexLinkTarget = Pick<IndexCardData, "id" | "slug" | "status">;

/**
 * Where a card leads: the public page `/i/<slug>`, or the builder for a draft
 * (`/create?draft=<id>`), because a draft has no detail page yet.
 */
export function indexHref(index: IndexLinkTarget): string {
  return index.status === "draft"
    ? `/create?draft=${encodeURIComponent(index.id)}`
    : `/i/${encodeURIComponent(index.slug)}`;
}

/** The builder with one company already selected, e.g. `/create?add=NVDA.XNAS`. */
export function createWithCompanyHref(symbol: string): string {
  return `/create?add=${encodeURIComponent(symbol)}`;
}

/** The absolute address of an index page, e.g. `https://indexator.app/i/robotics`. */
export function absoluteIndexUrl(origin: string, slug: string): string {
  return `${origin.replace(/\/+$/, "")}/i/${encodeURIComponent(slug)}`;
}

/** `/sign-in` or `/sign-up` carrying the page to come back to (open-redirect safe). */
export function authHref(page: "/sign-in" | "/sign-up", next: string | null | undefined): string {
  const target = safeRedirectPath(next, "/");
  return target === "/" ? page : `${page}?next=${encodeURIComponent(target)}`;
}

const SHARE_TAGLINE_MAX = 140;

/**
 * The neutral text that goes with a shared link: the index name and its tagline, nothing about
 * performance (a shared message must never read like a return claim).
 */
export function buildShareText(index: { name: string; tagline?: string | null }): string {
  const name = index.name.trim();
  const tagline = (index.tagline ?? "").replace(/\s+/g, " ").trim();
  if (!tagline) return `${name}, a thematic stock index on Indexator`;
  const short =
    tagline.length > SHARE_TAGLINE_MAX
      ? `${tagline.slice(0, SHARE_TAGLINE_MAX - 1).trimEnd()}…`
      : tagline;
  return `${name}: ${short}`;
}

export interface ShareIntent {
  id: "x" | "linkedin" | "whatsapp" | "email";
  label: string;
  href: string;
}

/** Share links for X, LinkedIn, WhatsApp and email, all prefilled with `buildShareText`. */
export function buildShareIntents(input: {
  url: string;
  name: string;
  tagline?: string | null;
}): ShareIntent[] {
  const text = buildShareText(input);
  const q = encodeURIComponent;
  return [
    { id: "x", label: "X", href: `https://x.com/intent/tweet?text=${q(text)}&url=${q(input.url)}` },
    {
      id: "linkedin",
      label: "LinkedIn",
      href: `https://www.linkedin.com/sharing/share-offsite/?url=${q(input.url)}`,
    },
    { id: "whatsapp", label: "WhatsApp", href: `https://wa.me/?text=${q(`${text} ${input.url}`)}` },
    {
      id: "email",
      label: "Email",
      href: `mailto:?subject=${q(`${input.name.trim()} on Indexator`)}&body=${q(`${text}\n\n${input.url}`)}`,
    },
  ];
}

/**
 * Whether a card's figures include hypothetical backtest values: always for a draft (no live
 * date), otherwise when the history starts before the publish date.
 */
export function includesBacktest(
  index: Pick<IndexCardData, "liveFrom" | "effectiveStart" | "stats">,
): boolean {
  if (!index.stats) return false;
  if (index.liveFrom === null) return true;
  return index.effectiveStart !== null && index.effectiveStart < index.liveFrom;
}
