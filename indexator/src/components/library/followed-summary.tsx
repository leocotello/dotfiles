import { Card, DataBadge, Delta, Stat } from "@/components/ui";
import type { FollowedIndicesSummary } from "@/lib/indices/types";
import { formatDate, pluralize } from "@/lib/utils/format";

const FIGURES: readonly { key: keyof FollowedIndicesSummary["average"]; label: string }[] = [
  { key: "change1d", label: "1 day" },
  { key: "ret1w", label: "1 week" },
  { key: "ret1m", label: "1 month" },
  { key: "ret3m", label: "3 months" },
  { key: "retYtd", label: "Year to date" },
  { key: "ret1y", label: "1 year" },
];

/**
 * The Following tab's overview: how many indices the user follows and the simple average of their
 * total returns per period. Labelled as an average of index returns, never as a portfolio.
 */
export function FollowedSummary({ summary }: { summary: FollowedIndicesSummary }) {
  const { average, sampleSize } = summary;
  return (
    <Card
      tone="sunken"
      padding="md"
      className="flex flex-col gap-4"
      role="region"
      aria-labelledby="followed-summary-title"
    >
      <div className="flex flex-col gap-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <h3 id="followed-summary-title" className="heading-sm text-ink">
            Average return of the indices you follow
          </h3>
          <DataBadge kind="total-return" size="sm" short />
          {summary.provenance.isDemo ? <DataBadge kind="demo" size="sm" /> : null}
        </div>
        <p className="text-sm text-pretty text-ink-secondary">
          {`${pluralize(summary.count, "index", "indices")} followed`}
          {summary.withTrackRecord < summary.count
            ? `, ${summary.withTrackRecord} with a track record`
            : ""}
          {summary.count > 0
            ? ` · ${summary.advancers} up and ${summary.decliners} down on the day`
            : ""}
          {summary.asOf ? ` · as of ${formatDate(summary.asOf)}` : ""}
        </p>
      </div>

      {summary.withTrackRecord === 0 ? (
        <p className="text-sm text-ink-secondary">
          No track record yet: none of the indices you follow has values to average.
        </p>
      ) : (
        <div className="grid grid-cols-3 gap-x-4 gap-y-4 sm:grid-cols-6">
          {FIGURES.map((figure) => (
            <Stat
              key={figure.key}
              size="sm"
              label={figure.label}
              value={<Delta value={average[figure.key]} />}
              sub={
                sampleSize[figure.key] < summary.withTrackRecord
                  ? `of ${sampleSize[figure.key]}`
                  : undefined
              }
            />
          ))}
        </div>
      )}

      <p className="text-xs text-pretty text-ink-tertiary">
        {summary.disclaimer} It does not represent money invested, and past or backtested returns
        say nothing about future ones.
      </p>
    </Card>
  );
}
