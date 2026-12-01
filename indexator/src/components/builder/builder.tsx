"use client";

import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  Check,
  CircleAlert,
  CloudCheck,
  RotateCw,
} from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useEffect, useReducer, useRef, useState } from "react";

import { Button, Spinner } from "@/components/ui";
import type { IndexVisibility } from "@/lib/domain/methodology";
import {
  previewIndexAction,
  publishIndexAction,
  updatePublishedIndexAction,
} from "@/lib/indices/actions";
import type { IndexPreview } from "@/lib/indices/types";
import { cn } from "@/lib/utils/cn";

import { PublishPanel, type PublishOutcome } from "./publish-panel";
import { Attribution, SummaryRail } from "./rail";
import { ReviewPanel, type SaveOutcome } from "./review-panel";
import {
  builderHref,
  builderReducer,
  canOpenStep,
  nextStep,
  parseStep,
  previewPayload,
  previousStep,
  resolveStep,
  STEP_IDS,
  stepMeta,
  stepProblem,
  summarizeChanges,
  updatePayload,
  weightShares,
  type BuilderState,
  type StepId,
} from "./state";
import { CompaniesStep } from "./step-companies";
import { NameStep } from "./step-name";
import { PreviewStep } from "./step-preview";
import { RulesStep } from "./step-rules";
import { WeightsStep } from "./step-weights";
import { PublishSuccess, type PublishedIndex } from "./success";
import type { BuilderReference } from "./types";
import { useDraftAutosave, type SaveStatus } from "./use-autosave";
import { useRemote } from "./use-remote";

export interface BuilderProps {
  initialState: BuilderState;
  /** Edit mode: the published index as stored, to show what will change. `null` when creating. */
  original: BuilderState | null;
  reference: BuilderReference;
  /** Draft members that can no longer be selected and were dropped on load. */
  dropped: string[];
}

/** The wizard for a draft, or the success screen of a draft that is already published. */
export type BuilderHostProps =
  (BuilderProps & { published?: undefined }) | { published: PublishedIndex };

interface HostSession {
  key: number;
  /** The draft this session belongs to. */
  id: string | null;
  props: BuilderHostProps;
  /** Set once the wizard of this session has published. */
  published: PublishedIndex | null;
}

function draftIdOf(props: BuilderHostProps): string | null {
  return props.published ? props.published.id : props.initialState.id;
}

/**
 * Keeps one wizard mounted while its own first save adds `?draft=<id>` to the address, and starts a
 * fresh one when the user navigates to another draft or to a blank `/create`. The success screen
 * stays inside the host, so the server refresh that follows publishing (it renders the published
 * case) does not remount it.
 */
export function BuilderHost(props: BuilderHostProps) {
  const draft = useSearchParams().get("draft");
  const [session, setSession] = useState<HostSession>(() => ({
    key: 0,
    id: draftIdOf(props),
    props,
    published: null,
  }));
  let active = session;
  if (draft !== session.id && draftIdOf(props) === draft) {
    active = { key: session.key + 1, id: draft, props, published: null };
    setSession(active);
  }
  const wizard = active.props;
  if (active.published) return <PublishSuccess key={active.key} index={active.published} />;
  if (wizard.published) return <PublishSuccess key={active.key} index={wizard.published} />;
  return (
    <Builder
      key={active.key}
      {...wizard}
      onAdopt={(id) => setSession((previous) => ({ ...previous, id }))}
      onPublished={(index) => setSession((previous) => ({ ...previous, published: index }))}
    />
  );
}

const reduceMotion = () =>
  typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** The five-step index builder used by `/create`, drafts, duplicates and `/i/<slug>/edit`. */
export function Builder({
  initialState,
  original,
  reference,
  dropped,
  onAdopt,
  onPublished,
}: BuilderProps & {
  onAdopt?: (id: string) => void;
  /** Called with the published index; the host then shows the success screen. */
  onPublished?: (index: PublishedIndex) => void;
}) {
  const today = reference.today;
  const [state, dispatch] = useReducer(builderReducer, initialState);
  const [showErrors, setShowErrors] = useState(false);
  const [baseline, setBaseline] = useState<BuilderState | null>(original);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const finishRef = useRef<HTMLDivElement>(null);
  const isEdit = state.mode === "edit";

  const searchParams = useSearchParams();
  const requested = parseStep(searchParams.get("step"));
  const step = resolveStep(state, requested, today);
  const stepRef = useRef(step);
  useEffect(() => {
    stepRef.current = step;
  });

  const autosave = useDraftAutosave({
    state,
    enabled: !isEdit,
    today,
    onCreated: (id, slug) => {
      dispatch({ type: "adopted", id, slug });
      onAdopt?.(id);
      window.history.replaceState(
        null,
        "",
        builderHref({ mode: "create", id, slug }, stepRef.current),
      );
    },
  });

  // Keep the address on a step that can be shown (a deep link to a later step lands on the first
  // incomplete one).
  useEffect(() => {
    if (requested === step) return;
    window.history.replaceState(
      null,
      "",
      builderHref({ mode: state.mode, id: state.id, slug: state.slug }, step),
    );
  }, [requested, step, state.mode, state.id, state.slug]);

  const changes = isEdit && baseline ? summarizeChanges(baseline, state) : null;
  useEffect(() => {
    if (!changes?.hasChanges) return;
    function onBeforeUnload(event: BeforeUnloadEvent) {
      event.preventDefault();
    }
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [changes?.hasChanges]);

  const marketCapKey =
    state.weightingMethod === "market_cap" && state.constituents.length > 0
      ? JSON.stringify([state.constituents.map((item) => item.id), state.currency, state.startDate])
      : null;
  const marketCap = useRemote<Record<string, number>>(marketCapKey, async () => {
    const result = await previewIndexAction({
      constituents: state.constituents.map((item) => ({ securityId: item.id })),
      weightingMethod: "market_cap",
      rebalanceFrequency: state.rebalanceFrequency,
      startDate: state.startDate,
      currency: state.currency,
    });
    return result.ok
      ? {
          ok: true,
          value: Object.fromEntries(
            result.preview.constituents.map((item) => [item.securityId, item.targetWeight]),
          ),
        }
      : { ok: false, error: result.error };
  });

  const previewKey = step === "preview" ? JSON.stringify(previewPayload(state)) : null;
  const preview = useRemote<IndexPreview>(
    previewKey,
    async () => {
      const result = await previewIndexAction(previewPayload(state));
      return result.ok ? { ok: true, value: result.preview } : { ok: false, error: result.error };
    },
    0,
  );

  const shares = weightShares(state, marketCap.data);
  const meta = stepMeta(step, state.mode);
  const index = STEP_IDS.indexOf(step);
  const problem = stepProblem(state, step, today);
  const next = nextStep(step);
  const back = previousStep(step);

  function goTo(target: StepId) {
    if (!canOpenStep(state, target, today)) return;
    setShowErrors(false);
    window.history.pushState(null, "", builderHref(state, target));
    window.scrollTo({ top: 0, behavior: reduceMotion() ? "auto" : "smooth" });
    requestAnimationFrame(() => headingRef.current?.focus({ preventScroll: true }));
  }

  function onContinue() {
    if (problem) {
      setShowErrors(true);
      return;
    }
    if (next) goTo(next);
  }

  async function publish(chosen: IndexVisibility, slug: string | null): Promise<PublishOutcome> {
    const saved = await autosave.flush();
    if (!saved.ok) return { ok: false, error: saved.error };
    const result = await publishIndexAction({
      id: saved.id,
      visibility: chosen,
      ...(slug ? { slug } : {}),
    });
    if (!result.ok) {
      const slugError = result.fieldErrors?.slug?.[0];
      return { ok: false, error: result.error, slugError };
    }
    window.scrollTo({ top: 0 });
    onPublished?.({
      id: result.id,
      slug: result.slug,
      name: state.name.trim(),
      tagline: state.tagline.trim(),
      visibility: result.visibility,
      icon: state.icon,
      color: state.color,
    });
    return { ok: true };
  }

  async function saveEdit(note: string): Promise<SaveOutcome> {
    const result = await updatePublishedIndexAction(updatePayload(state, note));
    if (!result.ok) {
      const field = result.fieldErrors ? Object.values(result.fieldErrors)[0]?.[0] : undefined;
      return { ok: false, error: field ?? result.error };
    }
    setBaseline(state);
    return result;
  }

  /** Step 5 on phones: brings the publish (or save) panel at the end of the long preview into view. */
  function toFinish() {
    const panel = finishRef.current;
    if (!panel) return;
    panel.scrollIntoView({ behavior: reduceMotion() ? "auto" : "smooth", block: "start" });
    panel
      .querySelector<HTMLElement>(
        '[role="radio"][aria-checked="true"], input, textarea, button:not([disabled])',
      )
      ?.focus({ preventScroll: true });
  }

  const publishBlocker =
    STEP_IDS.map((id) => stepProblem(state, id, today)).find((issue) => issue !== null) ?? null;

  return (
    <div className="pb-36 lg:pb-0">
      <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_18rem] lg:gap-10 xl:grid-cols-[minmax(0,1fr)_20rem] xl:gap-14">
        <div className="flex min-w-0 flex-col gap-6">
          <header className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
              <p className="eyebrow text-ink-tertiary">
                {isEdit ? `Editing ${initialState.name}` : "New index"} · Step {index + 1} of{" "}
                {STEP_IDS.length}
              </p>
              {isEdit ? null : (
                <SaveIndicator
                  status={autosave.status}
                  dirty={autosave.dirty}
                  onRetry={autosave.retry}
                />
              )}
            </div>
            <StepProgress state={state} current={step} today={today} onSelect={goTo} />
            <div className="flex flex-col gap-1">
              <h1 ref={headingRef} tabIndex={-1} className="display-sm text-ink outline-none">
                {meta.title}
              </h1>
              <p className="text-base text-ink-secondary">{meta.description}</p>
              <Attribution state={state} className="mt-1" />
            </div>
            {dropped.length > 0 ? (
              <p role="status" className="rounded-lg bg-warning-subtle px-3 py-2 text-sm text-ink">
                {dropped.join(", ")} {dropped.length === 1 ? "is" : "are"} no longer listed, so{" "}
                {dropped.length === 1 ? "it was" : "they were"} taken out of this draft.
              </p>
            ) : null}
            {step !== "name" ? (
              <div className="lg:hidden">
                <SummaryRail state={state} shares={shares} compact />
              </div>
            ) : null}
          </header>

          {/* Phones: a focused field scrolls clear of the sticky header and the step bar below. */}
          <div className="[&_:is(input,textarea)]:scroll-mt-32 [&_:is(input,textarea)]:scroll-mb-48 lg:[&_:is(input,textarea)]:scroll-my-0">
            {step === "name" ? (
              <NameStep
                state={state}
                dispatch={dispatch}
                reference={reference}
                showErrors={showErrors}
              />
            ) : step === "companies" ? (
              <CompaniesStep
                state={state}
                dispatch={dispatch}
                reference={reference}
                showErrors={showErrors}
              />
            ) : step === "weights" ? (
              <WeightsStep
                state={state}
                dispatch={dispatch}
                reference={reference}
                showErrors={showErrors}
                marketCap={{
                  weights: marketCap.current ? marketCap.data : null,
                  loading: marketCap.loading,
                  error: marketCap.error,
                  retry: marketCap.retry,
                }}
              />
            ) : step === "rules" ? (
              <RulesStep
                state={state}
                dispatch={dispatch}
                reference={reference}
                showErrors={showErrors}
              />
            ) : (
              <PreviewStep state={state} preview={preview}>
                <div ref={finishRef} className="scroll-mt-24">
                  {isEdit && baseline && changes ? (
                    <ReviewPanel
                      slug={state.slug ?? ""}
                      changes={changes}
                      blocker={publishBlocker}
                      onSave={saveEdit}
                    />
                  ) : (
                    <PublishPanel
                      indexId={state.id}
                      currentSlug={state.slug}
                      blocker={publishBlocker}
                      onPublish={publish}
                    />
                  )}
                </div>
              </PreviewStep>
            )}
          </div>

          <StepNav
            back={back}
            next={next}
            problem={problem}
            showProblem={showErrors || step !== "name"}
            finishLabel={isEdit ? "Review & save" : "Review & publish"}
            onBack={() => back && goTo(back)}
            onContinue={onContinue}
            onFinish={toFinish}
          />
        </div>

        <div className="hidden lg:block">
          <div className="sticky top-24 flex flex-col gap-4">
            <SummaryRail state={state} shares={shares} />
          </div>
        </div>
      </div>
    </div>
  );
}

/* -------------------------------- progress indicator ---------------------------- */

function StepProgress({
  state,
  current,
  today,
  onSelect,
}: {
  state: BuilderState;
  current: StepId;
  today: string;
  onSelect: (step: StepId) => void;
}) {
  const currentIndex = STEP_IDS.indexOf(current);
  return (
    <nav aria-label="Builder steps">
      <ol className="grid grid-cols-5 gap-1.5">
        {STEP_IDS.map((id, position) => {
          const meta = stepMeta(id, state.mode);
          const reachable = canOpenStep(state, id, today);
          const done = position < currentIndex;
          const isCurrent = id === current;
          return (
            <li key={id} className="min-w-0">
              <button
                type="button"
                disabled={!reachable || isCurrent}
                aria-current={isCurrent ? "step" : undefined}
                onClick={() => onSelect(id)}
                className="group flex min-h-11 w-full flex-col gap-1.5 rounded-md pt-1 text-left focus-ring disabled:cursor-default"
              >
                <span
                  aria-hidden
                  className={cn(
                    "h-1 w-full rounded-full transition-colors duration-base",
                    isCurrent || done ? "bg-accent" : "bg-fill-hover",
                  )}
                />
                <span
                  className={cn(
                    "flex items-center gap-1 truncate text-xs",
                    isCurrent
                      ? "font-semibold text-ink"
                      : reachable
                        ? "text-ink-secondary group-hover:text-ink"
                        : "text-ink-disabled",
                  )}
                >
                  {done ? <Check aria-hidden className="hidden size-3 shrink-0 sm:block" /> : null}
                  <span className="truncate">{meta.label}</span>
                  {done ? <span className="sr-only">, done</span> : null}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

/* ------------------------------------ navigation ------------------------------ */

function StepNav({
  back,
  next,
  problem,
  showProblem,
  finishLabel,
  onBack,
  onContinue,
  onFinish,
}: {
  back: StepId | null;
  next: StepId | null;
  problem: string | null;
  /** `false` keeps the hint back until the user has tried to continue (an untouched form). */
  showProblem: boolean;
  /** The last step's button on phones, where the panel that finishes is far down the page. */
  finishLabel: string;
  onBack: () => void;
  onContinue: () => void;
  onFinish: () => void;
}) {
  const message = next && showProblem ? problem : null;
  return (
    <div
      className={cn(
        "fixed inset-x-0 bottom-chrome z-sticky border-t border-line bg-surface px-4 pt-2 pb-safe",
        "lg:static lg:z-auto lg:border-t-0 lg:bg-transparent lg:px-0 lg:pt-4 lg:pb-0",
      )}
    >
      {message ? (
        <p
          id="step-problem"
          role="status"
          className="mb-2 flex items-start gap-1.5 text-sm text-warning"
        >
          <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
          {message}
        </p>
      ) : null}
      <div className="flex items-center gap-3 pb-2 lg:pb-0">
        {back ? (
          <Button
            variant="outline"
            leadingIcon={<ArrowLeft />}
            onClick={onBack}
            className="min-h-11"
          >
            Back
          </Button>
        ) : null}
        {next ? (
          // Not `disabled`: it stays in the tab order, and activating it shows what is missing.
          <Button
            className={cn(
              "ml-auto min-h-11 flex-1 sm:flex-none",
              "aria-disabled:pointer-events-auto aria-disabled:bg-fill aria-disabled:text-ink-disabled aria-disabled:shadow-none",
            )}
            trailingIcon={<ArrowRight />}
            aria-disabled={problem !== null || undefined}
            aria-describedby={message ? "step-problem" : undefined}
            onClick={onContinue}
          >
            Continue
          </Button>
        ) : (
          <Button
            className="ml-auto min-h-11 flex-1 sm:flex-none lg:hidden"
            trailingIcon={<ArrowDown />}
            onClick={onFinish}
          >
            {finishLabel}
          </Button>
        )}
      </div>
    </div>
  );
}

/* ----------------------------------- save status ------------------------------ */

function SaveIndicator({
  status,
  dirty,
  onRetry,
}: {
  status: SaveStatus;
  dirty: boolean;
  onRetry: () => void;
}) {
  let content: React.ReactNode;
  if (status.kind === "error") {
    content = (
      <span className="inline-flex items-center gap-1.5 text-loss">
        <CircleAlert aria-hidden className="size-3.5" />
        Not saved. {status.message}
        <Button variant="ghost" size="sm" leadingIcon={<RotateCw />} onClick={onRetry}>
          Retry
        </Button>
      </span>
    );
  } else if (
    status.kind === "saving" ||
    (dirty && status.kind !== "blocked" && status.kind !== "idle")
  ) {
    content = (
      <span className="inline-flex items-center gap-1.5">
        <Spinner size="xs" label="Saving" />
        Saving…
      </span>
    );
  } else if (status.kind === "saved") {
    content = (
      <span className="inline-flex items-center gap-1.5">
        <CloudCheck aria-hidden className="size-3.5 text-gain" />
        {status.weightsHeld ? "Draft saved (weights scaled to 100%)" : "Saved"}
      </span>
    );
  } else if (status.kind === "blocked") {
    content = status.message;
  } else {
    content = "Add a name and your draft saves itself.";
  }
  return (
    <p aria-live="polite" data-testid="save-status" className="text-xs text-ink-tertiary">
      {content}
    </p>
  );
}
