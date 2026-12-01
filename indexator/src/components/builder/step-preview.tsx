"use client";

import { ChevronDown, LineChart, TriangleAlert } from "lucide-react";

import { AllocationBar, DonutChart, PerformanceChart, WeightBars } from "@/components/charts";
import { DataBadge, Disclaimer, EmptyState, ErrorState, Skeleton } from "@/components/ui";
import type { ExposureSlice } from "@/lib/engine/types";
import type { IndexPreview } from "@/lib/indices/types";
import { formatDate } from "@/lib/utils/format";

import { targetExposures } from "./exposures";
import type { BuilderState } from "./state";
import type { RemoteState } from "./use-remote";

function shares(slices: readonly ExposureSlice[]) {
  return slices.map((slice) => ({ key: slice.key, label: slice.label, value: slice.weight }));
}

function Section({
  id,
  title,
  description,
  children,
}: {
  id: string;
  title: string;
  description?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <h2 id={id} className="heading-sm text-ink">
          {title}
        </h2>
        {description ? <p className="text-sm text-ink-secondary">{description}</p> : null}
      </div>
      {children}
    </section>
  );
}

/** Step 5's analysis of the index as it stands: composition, exposures, backtest, methodology. */
export function PreviewStep({
  state,
  preview,
  children,
}: {
  state: BuilderState;
  preview: RemoteState<IndexPreview>;
  /** The publish or save panel that follows the preview. */
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-10">
      {preview.error ? (
        <ErrorState title="The preview did not load" body={preview.error} onRetry={preview.retry} />
      ) : !preview.current || !preview.data ? (
        <PreviewSkeleton />
      ) : (
        <PreviewBody state={state} preview={preview.data} />
      )}
      {children}
    </div>
  );
}

function PreviewBody({ state, preview }: { state: BuilderState; preview: IndexPreview }) {
  const returnType = state.defaultReturnType;
  const name = state.name.trim() || "Your index";
  const isDemo = preview.provenance.isDemo;
  // The server's exposures are the drifted weights at the end of the backtest; this step describes
  // the targets the user set, so every chart here is drawn from them.
  const exposures = targetExposures(
    preview.constituents,
    new Map(state.constituents.map((item) => [item.id, item.company])),
  );
  return (
    <>
      <Section
        id="preview-backtest"
        title="Backtest"
        description={
          preview.hasTrackRecord && preview.effectiveStart
            ? `How these rules would have behaved since ${formatDate(preview.effectiveStart)}, starting at 1,000. Hypothetical: nobody held this basket.${
                state.mode === "edit"
                  ? " Your published values stay as they are; a change applies only from the next trading day."
                  : ""
              }`
            : undefined
        }
      >
        {preview.hasTrackRecord ? (
          <>
            <PerformanceChart
              label={`Backtest of ${name}`}
              defaultPeriod="ALL"
              liveFrom={null}
              series={[
                {
                  id: "index",
                  label: name,
                  points: preview.points.map((point) => ({
                    date: point.date,
                    value: returnType === "total" ? point.tr : point.pr,
                  })),
                },
              ]}
              caption={
                <span className="flex flex-wrap items-center gap-1.5">
                  <DataBadge kind="backtest" size="sm" />
                  {isDemo ? <DataBadge kind="demo" size="sm" /> : null}
                  <DataBadge
                    kind={returnType === "total" ? "total-return" : "price-return"}
                    size="sm"
                  />
                  {preview.asOf ? (
                    <span className="text-xs text-ink-tertiary">
                      As of {formatDate(preview.asOf)}
                    </span>
                  ) : null}
                </span>
              }
            />
            <Disclaimer preset="backtest" />
            {isDemo ? <Disclaimer preset="demo" withLink /> : null}
          </>
        ) : (
          <EmptyState
            framed
            size="sm"
            icon={<LineChart />}
            title="No verified track record yet"
            body={
              preview.trackRecordReason ??
              "There is not enough price history to calculate this index yet."
            }
          />
        )}
      </Section>

      {preview.warnings.length > 0 ? (
        <Section id="preview-warnings" title="Things to know">
          <ul className="flex flex-col gap-2">
            {preview.warnings.map((warning, index) => (
              <li
                key={`${warning.code}-${warning.securityId ?? ""}-${index}`}
                className="flex gap-2 rounded-lg bg-warning-subtle px-3 py-2 text-sm text-ink"
              >
                <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-warning" />
                <span>{warning.message}</span>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      <Section
        id="preview-composition"
        title="Composition"
        description={`${preview.constituents.length} companies and their target weights.`}
      >
        <AllocationBar data={shares(exposures.company)} label="Target weight distribution" />
        <WeightBars
          label="Target weights"
          subMono
          rows={preview.constituents.map((item) => ({
            key: item.securityId,
            label: item.name,
            sub: item.ticker,
            value: item.targetWeight,
          }))}
        />
      </Section>

      <div className="grid gap-10 sm:grid-cols-2">
        <Section id="preview-sectors" title="Sector exposure" description="By target weight.">
          {exposures.sector.length > 0 ? (
            <DonutChart
              data={shares(exposures.sector)}
              label="Sector exposure by target weight"
              centerLabel={exposures.sector.length === 1 ? "sector" : "sectors"}
            />
          ) : (
            <p className="text-sm text-ink-secondary">No sectors to show yet.</p>
          )}
        </Section>
        <Section
          id="preview-countries"
          title="Geographic exposure"
          description="By target weight, by headquarters."
        >
          {exposures.country.length > 0 ? (
            <DonutChart
              data={shares(exposures.country)}
              label="Geographic exposure by target weight"
              centerLabel={exposures.country.length === 1 ? "country" : "countries"}
            />
          ) : (
            <p className="text-sm text-ink-secondary">No countries to show yet.</p>
          )}
        </Section>
      </div>

      <Section
        id="preview-methodology"
        title="Methodology"
        description={preview.methodology.summary}
      >
        <div className="divide-y divide-line rounded-xl border border-line">
          {preview.methodology.sections.map((section) => (
            <details key={section.id} className="group">
              <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-4 py-3 text-base text-ink focus-ring [&::-webkit-details-marker]:hidden">
                {section.title}
                <ChevronDown
                  aria-hidden
                  className="size-4 shrink-0 text-ink-tertiary transition-transform group-open:rotate-180"
                />
              </summary>
              <div className="flex flex-col gap-2 px-4 pb-4 text-sm text-ink-secondary">
                {section.paragraphs.map((paragraph) => (
                  <p key={paragraph}>{paragraph}</p>
                ))}
                {section.formulas?.length ? (
                  <ul className="flex flex-col gap-1">
                    {section.formulas.map((formula) => (
                      <li
                        key={formula}
                        className="overflow-x-auto rounded-md bg-sunken px-2 py-1 font-mono text-xs"
                      >
                        {formula}
                      </li>
                    ))}
                  </ul>
                ) : null}
                {section.bullets?.length ? (
                  <ul className="flex list-disc flex-col gap-1 pl-5">
                    {section.bullets.map((bullet) => (
                      <li key={bullet}>{bullet}</li>
                    ))}
                  </ul>
                ) : null}
              </div>
            </details>
          ))}
        </div>
        <p className="text-xs text-ink-tertiary">{preview.methodology.disclaimer}</p>
      </Section>
    </>
  );
}

function PreviewSkeleton() {
  return (
    <div aria-busy="true" aria-label="Calculating the preview" className="flex flex-col gap-6">
      <Skeleton className="h-5 w-32" />
      <Skeleton className="h-64 w-full rounded-xl" />
      <Skeleton className="h-7 w-full rounded-md" />
      <div className="grid gap-6 sm:grid-cols-2">
        <Skeleton className="h-44 w-full rounded-xl" />
        <Skeleton className="h-44 w-full rounded-xl" />
      </div>
    </div>
  );
}
