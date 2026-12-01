import Link from "next/link";
import { ChevronDown } from "lucide-react";

import { Badge, Card, Disclaimer } from "@/components/ui";
import { REBALANCE_FREQUENCIES, RETURN_TYPES, WEIGHTING_METHODS } from "@/lib/domain/methodology";
import type { IndexDetail, IndexVersionSummary } from "@/lib/indices/types";
import { formatDate, formatIndexLevel } from "@/lib/utils/format";

const EVENT_LABELS: Record<IndexDetail["events"][number]["type"], string> = {
  inception: "Start",
  rebalance: "Rebalance",
  reconstitution: "New composition",
  entry: "Company joined",
};

/** How many audit-log entries show before "Show all". */
const EVENTS_SHOWN = 8;

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <dt className="text-xs text-ink-tertiary">{label}</dt>
      <dd className="text-sm text-pretty text-ink">{children}</dd>
    </div>
  );
}

function refs(list: IndexVersionSummary["added"]): string {
  return list.map((ref) => `${ref.name} (${ref.ticker})`).join(", ");
}

function VersionItem({ version }: { version: IndexVersionSummary }) {
  return (
    <li className="relative flex flex-col gap-1 border-l border-line pb-5 pl-5 last:pb-0">
      <span
        aria-hidden
        className="absolute top-1.5 -left-[0.3125rem] size-2.5 rounded-full bg-line-strong"
      />
      <p className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-medium text-ink">{`Version ${version.version}`}</span>
        <span className="text-xs text-ink-tertiary">
          {`${version.isPending ? "Applies from" : "From"} ${formatDate(version.effectiveFrom)}`}
        </span>
        {version.isCurrent ? (
          <Badge size="sm" variant="accent">
            Current
          </Badge>
        ) : null}
        {version.isPending ? (
          <Badge size="sm" variant="warning">
            Scheduled
          </Badge>
        ) : null}
      </p>
      <p className="text-sm text-pretty text-ink-secondary">
        {`${version.constituentsCount} companies, ${WEIGHTING_METHODS[version.weightingMethod].label.toLowerCase()}, ${REBALANCE_FREQUENCIES[version.rebalanceFrequency].label.toLowerCase()}.`}
      </p>
      {version.added.length > 0 ? (
        <p className="text-sm text-pretty text-ink-secondary">
          <span className="font-medium text-gain">Added: </span>
          {refs(version.added)}
        </p>
      ) : null}
      {version.removed.length > 0 ? (
        <p className="text-sm text-pretty text-ink-secondary">
          <span className="font-medium text-loss">Removed: </span>
          {refs(version.removed)}
        </p>
      ) : null}
      {version.note ? (
        <p className="max-w-prose text-sm text-pretty text-ink">{`“${version.note}”`}</p>
      ) : null}
    </li>
  );
}

function EventList({ events }: { events: IndexDetail["events"] }) {
  const row = (event: IndexDetail["events"][number], key: number) => (
    <li key={key} className="flex flex-col gap-0.5 py-2.5 sm:flex-row sm:gap-4">
      <span className="w-28 shrink-0 text-xs text-ink-tertiary tabular-nums sm:pt-0.5">
        {formatDate(event.date)}
      </span>
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className="text-sm font-medium text-ink">{EVENT_LABELS[event.type]}</span>
        {event.note ? (
          <span className="text-sm text-pretty text-ink-secondary">{event.note}</span>
        ) : null}
      </span>
    </li>
  );
  const head = events.slice(0, EVENTS_SHOWN);
  const rest = events.slice(EVENTS_SHOWN);
  return (
    <div className="flex flex-col">
      <ol className="divide-y divide-line">{head.map((event, i) => row(event, i))}</ol>
      {rest.length > 0 ? (
        <details className="group">
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1 rounded-sm text-sm font-medium text-accent-ink focus-ring">
            <span className="group-open:hidden">{`Show ${rest.length} earlier events`}</span>
            <span className="hidden group-open:inline">Show fewer</span>
            <ChevronDown aria-hidden className="size-4 group-open:rotate-180" />
          </summary>
          <ol className="divide-y divide-line">
            {rest.map((event, i) => row(event, i + EVENTS_SHOWN))}
          </ol>
        </details>
      ) : null}
    </div>
  );
}

/**
 * The creator's thesis, the methodology in plain language, the version history and the
 * calculation's event log, with links to the general methodology and data pages.
 */
export function AboutSection({ detail }: { detail: IndexDetail }) {
  // While an edited version waits for its effective date, the figures on the page still come from
  // the version in force, so the methodology described is that one's.
  const { inForce } = detail;
  const methodology = inForce?.methodology ?? detail.methodology;
  const weightingMethod = inForce?.weightingMethod ?? detail.weightingMethod;
  const rebalanceFrequency = inForce?.rebalanceFrequency ?? detail.rebalanceFrequency;
  const sections = methodology.sections.filter((section) => section.id !== "overview");
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:gap-8">
      <div className="flex min-w-0 flex-col gap-6">
        <div className="flex flex-col gap-2">
          <h3 className="heading-md text-ink">The thesis</h3>
          {detail.thesis ? (
            detail.thesis.split(/\n{2,}/).map((paragraph, i) => (
              <p key={i} className="max-w-prose text-base text-pretty whitespace-pre-line text-ink">
                {paragraph}
              </p>
            ))
          ) : (
            <p className="text-sm text-ink-secondary">
              The creator has not written a thesis for this index yet.
            </p>
          )}
        </div>

        <div className="flex flex-col gap-3">
          <h3 className="heading-md text-ink">How it is calculated</h3>
          <p className="max-w-prose text-base text-pretty text-ink">{methodology.summary}</p>
          {inForce ? (
            <p
              role="note"
              className="max-w-prose rounded-lg bg-warning-subtle px-3 py-2 text-sm text-pretty text-ink"
            >
              {`A new version (${detail.constituents.length} companies, ${WEIGHTING_METHODS[detail.weightingMethod].label.toLowerCase()}, ${REBALANCE_FREQUENCIES[detail.rebalanceFrequency].label.toLowerCase()}) takes effect on ${formatDate(detail.compositionEffectiveFrom)}. Until then the index is calculated as described here.`}
            </p>
          ) : null}
          <dl className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3">
            <Fact label="Weighting">{WEIGHTING_METHODS[weightingMethod].label}</Fact>
            <Fact label="Rebalancing">{REBALANCE_FREQUENCIES[rebalanceFrequency].label}</Fact>
            <Fact label="Start">
              {`${formatIndexLevel(detail.baseValue, 0)} on ${formatDate(detail.performance?.effectiveStart ?? detail.startDate)}`}
            </Fact>
            <Fact label="Currency">{detail.currency}</Fact>
            <Fact label="Shown by default">{RETURN_TYPES[detail.defaultReturnType].label}</Fact>
            <Fact label="Data source">
              {`${detail.provenance.source}${detail.provenance.isDemo ? " (simulated demo data)" : ""}`}
            </Fact>
            <Fact label="Live since">
              {detail.publishedAt
                ? formatDate(detail.performance?.liveFrom ?? null)
                : "Not published"}
            </Fact>
          </dl>
          <div className="flex flex-col divide-y divide-line rounded-xl border border-line">
            {sections.map((section) => (
              <details key={section.id} className="group">
                <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 rounded-xl px-4 text-sm font-medium focus-ring hover:bg-fill">
                  {section.title}
                  <ChevronDown
                    aria-hidden
                    className="size-4 shrink-0 text-ink-tertiary transition-transform duration-fast group-open:rotate-180"
                  />
                </summary>
                <div className="flex flex-col gap-2 px-4 pb-4">
                  {section.paragraphs.map((paragraph, i) => (
                    <p key={i} className="max-w-prose text-sm text-pretty text-ink-secondary">
                      {paragraph}
                    </p>
                  ))}
                  {section.formulas?.length ? (
                    <pre className="overflow-x-auto rounded-lg bg-sunken p-3 font-mono text-xs whitespace-pre-wrap text-ink-secondary">
                      {section.formulas.join("\n")}
                    </pre>
                  ) : null}
                  {section.bullets?.length ? (
                    <ul className="flex list-disc flex-col gap-1 pl-5 text-sm text-ink-secondary">
                      {section.bullets.map((bullet, i) => (
                        <li key={i} className="text-pretty">
                          {bullet}
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </div>
              </details>
            ))}
          </div>
          <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-ink-secondary">
            <Link href="/about/methodology" className="link">
              How every index is calculated
            </Link>
            <Link href="/about/data" className="link">
              About our market data
            </Link>
          </p>
          <Disclaimer>{methodology.disclaimer}</Disclaimer>
        </div>
      </div>

      <div className="flex min-w-0 flex-col gap-6">
        <Card padding="md" className="flex flex-col gap-4">
          <h3 className="heading-sm text-ink">Version history</h3>
          {detail.versions.length > 0 ? (
            <ol className="flex flex-col pl-1">
              {detail.versions.map((version) => (
                <VersionItem key={version.id} version={version} />
              ))}
            </ol>
          ) : (
            <p className="text-sm text-ink-secondary">No versions recorded yet.</p>
          )}
        </Card>
        <Card padding="md" className="flex flex-col gap-2">
          <h3 className="heading-sm text-ink">Event log</h3>
          <p className="text-sm text-pretty text-ink-secondary">
            Every rebalance, composition change and late entry the calculation went through.
          </p>
          {detail.events.length > 0 ? (
            <EventList events={detail.events} />
          ) : (
            <p className="text-sm text-ink-secondary">
              Nothing yet: events appear once the index has a computed history.
            </p>
          )}
        </Card>
        {detail.warnings.length > 0 ? (
          <Card tone="sunken" padding="md" className="flex flex-col gap-2">
            <h3 className="heading-sm text-ink">Notes on the data</h3>
            <ul className="flex list-disc flex-col gap-1.5 pl-5 text-sm text-ink-secondary">
              {detail.warnings.map((warning, i) => (
                <li key={i} className="text-pretty">
                  {warning.message}
                </li>
              ))}
            </ul>
          </Card>
        ) : null}
      </div>
    </div>
  );
}
