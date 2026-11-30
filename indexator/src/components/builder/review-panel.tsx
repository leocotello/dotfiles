"use client";

import { ArrowRight, CalendarClock } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { Button, Field, Textarea } from "@/components/ui";
import { REBALANCE_FREQUENCIES, WEIGHTING_METHODS } from "@/lib/domain/methodology";
import { VERSION_NOTE_MAX } from "@/lib/indices/schemas";
import type { UpdatePublishedResult } from "@/lib/indices/types";
import { formatDate } from "@/lib/utils/format";

import type { ChangeSummary } from "./state";
import { formatBps } from "./weights";

export type SaveOutcome = ({ ok: true } & UpdatePublishedResult) | { ok: false; error: string };

function names(list: readonly { name: string; ticker: string }[]): string {
  return list.map((item) => `${item.name} (${item.ticker})`).join(", ");
}

/** Edit mode's last step: what will change, the version notice, and Save. */
export function ReviewPanel({
  slug,
  changes,
  blocker,
  onSave,
}: {
  slug: string;
  changes: ChangeSummary;
  blocker: string | null;
  onSave: (note: string) => Promise<SaveOutcome>;
}) {
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<UpdatePublishedResult | null>(null);

  async function save() {
    setBusy(true);
    setError(null);
    const outcome = await onSave(note);
    setBusy(false);
    if (outcome.ok) {
      setSaved(outcome);
      setNote("");
    } else {
      setError(outcome.error);
    }
  }

  return (
    <section
      aria-labelledby="review-title"
      className="flex flex-col gap-5 rounded-2xl border border-line bg-surface p-4 sm:p-6"
    >
      <div className="flex flex-col gap-1">
        <h2 id="review-title" className="heading-md text-ink">
          Your changes
        </h2>
        {!changes.hasChanges ? (
          <p className="text-sm text-ink-secondary">
            {saved ? "Everything is saved." : "Nothing has changed yet."}
          </p>
        ) : null}
      </div>

      {saved ? (
        <div role="status" className="flex flex-col gap-2 rounded-lg bg-gain-subtle px-4 py-3">
          <p className="text-base text-ink">
            {saved.compositionChanged
              ? `Saved as version ${saved.version}. The new composition applies from ${formatDate(saved.effectiveFrom)}; past values did not change.`
              : "Saved. The changes are visible right away."}
          </p>
          <Link href={`/i/${slug}`} className="inline-flex items-center gap-1 link text-sm">
            View index <ArrowRight aria-hidden className="size-3.5" />
          </Link>
        </div>
      ) : null}

      {changes.details.length > 0 ? (
        <div className="flex flex-col gap-1">
          <h3 className="text-sm font-medium text-ink">Details</h3>
          <p className="text-sm text-ink-secondary">
            {changes.details.join(", ")}. These apply as soon as you save.
          </p>
        </div>
      ) : null}

      {changes.compositionChanged ? (
        <>
          <div
            role="note"
            data-testid="new-version-notice"
            className="flex gap-3 rounded-lg bg-info-subtle px-4 py-3 text-ink"
          >
            <CalendarClock aria-hidden className="mt-0.5 size-5 shrink-0 text-info" />
            <p className="text-base">
              Composition changes create a new version that takes effect from the next trading day.
              Past values will not change.
            </p>
          </div>
          <dl className="flex flex-col gap-3 text-sm">
            {changes.added.length > 0 ? (
              <div>
                <dt className="font-medium text-ink">Added</dt>
                <dd className="text-ink-secondary">{names(changes.added)}</dd>
              </div>
            ) : null}
            {changes.removed.length > 0 ? (
              <div>
                <dt className="font-medium text-ink">Removed</dt>
                <dd className="text-ink-secondary">{names(changes.removed)}</dd>
              </div>
            ) : null}
            {changes.reweighted.length > 0 ? (
              <div>
                <dt className="font-medium text-ink">Reweighted</dt>
                <dd className="text-ink-secondary">
                  <ul className="flex flex-col gap-0.5">
                    {changes.reweighted.map((change) => (
                      <li key={change.company.securityId} className="tabular-nums">
                        {change.company.name}: {formatBps(change.fromBps)}% →{" "}
                        {formatBps(change.toBps)}%
                      </li>
                    ))}
                  </ul>
                </dd>
              </div>
            ) : null}
            {changes.method ? (
              <div>
                <dt className="font-medium text-ink">Weighting</dt>
                <dd className="text-ink-secondary">
                  {WEIGHTING_METHODS[changes.method.from].label} →{" "}
                  {WEIGHTING_METHODS[changes.method.to].label}
                </dd>
              </div>
            ) : null}
            {changes.rebalance ? (
              <div>
                <dt className="font-medium text-ink">Rebalancing</dt>
                <dd className="text-ink-secondary">
                  {REBALANCE_FREQUENCIES[changes.rebalance.from].label} →{" "}
                  {REBALANCE_FREQUENCIES[changes.rebalance.to].label}
                </dd>
              </div>
            ) : null}
          </dl>
          <Field
            label="Note for the version history"
            optional
            hint="Say what changed and why. Followers see it on the index page."
          >
            <Textarea
              value={note}
              rows={2}
              maxLength={VERSION_NOTE_MAX}
              showCount
              onChange={(event) => setNote(event.target.value)}
            />
          </Field>
        </>
      ) : null}

      {error || blocker ? (
        <p role="alert" className="text-sm text-loss">
          {error ?? blocker}
        </p>
      ) : null}

      <Button
        size="lg"
        fullWidth
        loading={busy}
        disabled={busy || !changes.hasChanges || Boolean(blocker)}
        onClick={save}
      >
        {changes.compositionChanged ? "Save new version" : "Save changes"}
      </Button>
    </section>
  );
}
