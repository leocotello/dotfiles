"use client";

import { Check, Plus, Search, StickyNote, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";

import {
  Button,
  Chip,
  DataBadge,
  EmptyState,
  ErrorState,
  Field,
  IconButton,
  Input,
  ResponsiveDialog,
  ResponsiveDialogBody,
  ResponsiveDialogContent,
  ResponsiveDialogDescription,
  ResponsiveDialogFooter,
  ResponsiveDialogHeader,
  ResponsiveDialogTitle,
  Select,
  Skeleton,
} from "@/components/ui";
import { MAX_CONSTITUENTS, MIN_CONSTITUENTS } from "@/lib/domain/methodology";
import { cn } from "@/lib/utils/cn";
import { formatCompactCurrency, formatDate } from "@/lib/utils/format";

import { isSelectable, RATIONALE_MAX, unselectableReason, type BuilderConstituent } from "./state";
import type { StepProps } from "./step-props";
import type { BuilderCompany, CompanySearchResponse } from "./types";

const ANY = "any";
const SEARCH_DEBOUNCE_MS = 250;

/** A tile with the ticker's first letters. Company logos are not licensed, so none are shown. */
export function CompanyMonogram({
  ticker,
  size = "md",
  className,
}: {
  ticker: string;
  size?: "sm" | "md";
  className?: string;
}) {
  const letters = ticker.replace(/[^A-Za-z0-9]/g, "").slice(0, ticker.length > 4 ? 3 : 4);
  return (
    <span
      aria-hidden
      className={cn(
        "grid shrink-0 place-items-center rounded-md border border-line bg-sunken font-mono font-semibold tracking-tight text-ink-secondary",
        size === "md" ? "size-10 text-xs" : "size-7 text-2xs",
        className,
      )}
    >
      {letters || "?"}
    </span>
  );
}

function companyLine(company: BuilderCompany): string {
  return `${company.ticker} · ${company.exchangeCode}`;
}

/* --------------------------------- search hook --------------------------------- */

interface SearchQuery {
  q: string;
  sector: string;
  country: string;
}

interface SearchView {
  response: CompanySearchResponse | null;
  items: BuilderCompany[];
  loading: boolean;
  loadingMore: boolean;
  error: string | null;
  retry: () => void;
  loadMore: () => void;
}

async function fetchCompanies(query: SearchQuery, offset: number): Promise<CompanySearchResponse> {
  const params = new URLSearchParams();
  if (query.q.trim()) params.set("q", query.q.trim());
  if (query.sector !== ANY) params.set("sector", query.sector);
  if (query.country !== ANY) params.set("country", query.country);
  if (offset > 0) params.set("offset", String(offset));
  const response = await fetch(`/api/securities?${params}`, {
    headers: { accept: "application/json" },
  });
  if (response.status === 429) throw new Error("Too many searches. Try again in a moment.");
  if (!response.ok) throw new Error("Search is not available right now.");
  return (await response.json()) as CompanySearchResponse;
}

function useCompanySearch(query: SearchQuery): SearchView {
  const key = `${query.q.trim().toLowerCase()}|${query.sector}|${query.country}`;
  const [state, setState] = useState<{
    key: string;
    response: CompanySearchResponse | null;
    items: BuilderCompany[];
    error: string | null;
  } | null>(null);
  const [more, setMore] = useState<{ key: string; offset: number } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const queryRef = useRef(query);
  useEffect(() => {
    queryRef.current = query;
  });

  useEffect(() => {
    let active = true;
    const timer = setTimeout(async () => {
      try {
        const response = await fetchCompanies(queryRef.current, 0);
        if (!active) return;
        setState({
          key,
          response,
          items: response.groups.flatMap((group) => group.items),
          error: null,
        });
      } catch (error) {
        if (active) {
          setState({ key, response: null, items: [], error: (error as Error).message });
        }
      }
    }, SEARCH_DEBOUNCE_MS);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [key, attempt]);

  useEffect(() => {
    if (!more || more.key !== key) return;
    let active = true;
    (async () => {
      try {
        const response = await fetchCompanies(queryRef.current, more.offset);
        if (!active) return;
        setState((previous) =>
          previous && previous.key === key
            ? {
                ...previous,
                response: { ...response, groups: previous.response?.groups ?? response.groups },
                items: [...previous.items, ...response.groups.flatMap((group) => group.items)],
              }
            : previous,
        );
      } catch {
        // The first page stays; "Show more" can be pressed again.
      } finally {
        if (active) setMore(null);
      }
    })();
    return () => {
      active = false;
    };
  }, [more, key]);

  const current = state?.key === key ? state : null;
  return {
    response: current?.response ?? null,
    items: current?.items ?? [],
    loading: current === null,
    loadingMore: more !== null && more.key === key,
    error: current?.error ?? null,
    retry: () => setAttempt((value) => value + 1),
    loadMore: () => {
      const offset = current?.response?.nextOffset;
      if (offset != null) setMore({ key, offset });
    },
  };
}

/* ---------------------------------- the step ----------------------------------- */

export function CompaniesStep({ state, dispatch, reference }: StepProps) {
  const [query, setQuery] = useState<SearchQuery>({ q: "", sector: ANY, country: ANY });
  const [details, setDetails] = useState<BuilderCompany | null>(null);
  const [notesOpen, setNotesOpen] = useState(false);
  const search = useCompanySearch(query);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const statusId = useId();

  const selectedIds = new Set(state.constituents.map((item) => item.id));
  const count = state.constituents.length;
  const full = count >= MAX_CONSTITUENTS;

  const toggle = (company: BuilderCompany) => {
    if (selectedIds.has(company.securityId)) {
      dispatch({ type: "removeCompany", securityId: company.securityId });
    } else {
      dispatch({ type: "addCompany", company });
    }
  };

  function onListKeyDown(event: React.KeyboardEvent) {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    const actions = [
      ...(listRef.current?.querySelectorAll<HTMLButtonElement>("[data-row-action]") ?? []),
    ];
    if (actions.length === 0) return;
    const index = actions.indexOf(document.activeElement as HTMLButtonElement);
    event.preventDefault();
    if (event.key === "ArrowDown") {
      actions[Math.min(index + 1, actions.length - 1)]?.focus();
    } else if (index <= 0) {
      inputRef.current?.focus();
    } else {
      actions[index - 1]?.focus();
    }
  }

  const response = search.response;
  const isDemo = response?.dataSource.isDemo ?? reference.dataSource.isDemo;
  const announce = search.loading
    ? "Searching…"
    : search.error
      ? search.error
      : response?.mode === "results"
        ? `${response.total} ${response.total === 1 ? "company" : "companies"} found.`
        : "Suggestions shown.";

  return (
    <div className="flex flex-col gap-6">
      <SelectedCompanies
        constituents={state.constituents}
        onRemove={(id) => dispatch({ type: "removeCompany", securityId: id })}
        onOpenNotes={() => setNotesOpen(true)}
        onOpenDetails={setDetails}
      />

      <section aria-labelledby="company-search-title" className="flex flex-col gap-4">
        <h2 id="company-search-title" className="heading-sm text-ink">
          Find companies
        </h2>
        <div onKeyDown={onListKeyDown} className="flex flex-col gap-3">
          <Input
            ref={inputRef}
            type="search"
            value={query.q}
            onChange={(event) => setQuery((previous) => ({ ...previous, q: event.target.value }))}
            placeholder="Company, ticker or exchange"
            aria-label="Search companies by name, ticker or exchange"
            aria-describedby={statusId}
            aria-controls="company-results"
            autoComplete="off"
            enterKeyHint="search"
            // The custom clear button replaces the browser's own, which would sit beside it.
            inputClassName="[&::-webkit-search-cancel-button]:appearance-none"
            leading={<Search aria-hidden />}
            trailing={
              query.q ? (
                <IconButton
                  aria-label="Clear search"
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setQuery((previous) => ({ ...previous, q: "" }));
                    inputRef.current?.focus();
                  }}
                >
                  <X />
                </IconButton>
              ) : null
            }
          />
          <div className="grid grid-cols-2 gap-2">
            <Select
              aria-label="Sector"
              size="sm"
              value={query.sector}
              onValueChange={(sector) => setQuery((previous) => ({ ...previous, sector }))}
              options={[
                { value: ANY, label: "Any sector" },
                ...reference.sectors.map((sector) => ({
                  value: sector.value,
                  label: sector.label,
                })),
              ]}
            />
            <Select
              aria-label="Country or market"
              size="sm"
              value={query.country}
              onValueChange={(country) => setQuery((previous) => ({ ...previous, country }))}
              options={[
                { value: ANY, label: "Any country" },
                ...reference.countries.map((country) => ({
                  value: country.value,
                  label: country.label,
                })),
              ]}
            />
          </div>

          <div className="flex min-h-6 flex-wrap items-center justify-between gap-2">
            <p id={statusId} aria-live="polite" className="text-sm text-ink-secondary">
              {response?.mode === "suggestions" && !search.loading
                ? "Start typing, or pick from these suggestions."
                : announce}
            </p>
            {isDemo ? (
              <span className="inline-flex items-center gap-1.5 text-xs text-ink-tertiary">
                Market caps
                <DataBadge kind="demo" short size="sm" />
              </span>
            ) : null}
          </div>

          {full ? (
            <p
              role="status"
              className="rounded-lg bg-warning-subtle px-3 py-2 text-sm text-warning"
            >
              You have added {MAX_CONSTITUENTS} companies, the most an index can hold. Remove one to
              add another.
            </p>
          ) : null}

          <div ref={listRef} id="company-results">
            {search.loading ? (
              <ResultsSkeleton />
            ) : search.error ? (
              <ErrorState
                size="sm"
                title="Search did not work"
                body={search.error}
                onRetry={search.retry}
              />
            ) : search.items.length === 0 ? (
              <EmptyState
                size="sm"
                icon={<Search />}
                title="No companies match"
                body="Try a ticker such as NVDA, a company name, or an exchange such as NYSE or B3. Clearing the filters can help too."
                action={
                  query.sector !== ANY || query.country !== ANY ? (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        setQuery((previous) => ({ ...previous, sector: ANY, country: ANY }))
                      }
                    >
                      Clear filters
                    </Button>
                  ) : undefined
                }
              />
            ) : response?.mode === "suggestions" ? (
              <div className="flex flex-col gap-5">
                {response.groups.map((group) => (
                  <div key={group.id} className="flex flex-col gap-1">
                    <h3 className="eyebrow text-ink-tertiary">{group.title}</h3>
                    <CompanyList
                      companies={group.items}
                      selectedIds={selectedIds}
                      full={full}
                      onToggle={toggle}
                      onOpen={setDetails}
                    />
                  </div>
                ))}
              </div>
            ) : (
              <div className="flex flex-col gap-3">
                <CompanyList
                  companies={search.items}
                  selectedIds={selectedIds}
                  full={full}
                  onToggle={toggle}
                  onOpen={setDetails}
                />
                {response?.nextOffset != null ? (
                  <Button
                    variant="outline"
                    className="self-center"
                    loading={search.loadingMore}
                    onClick={search.loadMore}
                  >
                    Show more
                  </Button>
                ) : null}
              </div>
            )}
          </div>
        </div>
      </section>

      <CompanySheet
        company={details}
        selected={details ? selectedIds.has(details.securityId) : false}
        full={full}
        isDemo={reference.dataSource.isDemo}
        onToggle={(company) => toggle(company)}
        onOpenChange={(open) => {
          if (!open) setDetails(null);
        }}
      />
      <NotesDialog
        open={notesOpen}
        onOpenChange={setNotesOpen}
        constituents={state.constituents}
        onChange={(securityId, rationale) =>
          dispatch({ type: "setRationale", securityId, rationale })
        }
      />
    </div>
  );
}

/* -------------------------------- selected list -------------------------------- */

function SelectedCompanies({
  constituents,
  onRemove,
  onOpenNotes,
  onOpenDetails,
}: {
  constituents: readonly BuilderConstituent[];
  onRemove: (securityId: string) => void;
  onOpenNotes: () => void;
  onOpenDetails: (company: BuilderCompany) => void;
}) {
  const count = constituents.length;
  const missing = Math.max(0, MIN_CONSTITUENTS - count);
  const notes = constituents.filter((item) => item.rationale.trim()).length;
  return (
    <section
      aria-labelledby="selected-companies-title"
      className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-4"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="selected-companies-title" className="heading-sm text-ink">
          Your companies{" "}
          <span className="font-mono text-ink-secondary tabular-nums" aria-live="polite">
            {count}
            <span className="text-ink-tertiary"> / {MAX_CONSTITUENTS}</span>
          </span>
        </h2>
        {count > 0 ? (
          <Button variant="ghost" size="sm" leadingIcon={<StickyNote />} onClick={onOpenNotes}>
            {notes > 0 ? `Notes (${notes})` : "Add notes"}
          </Button>
        ) : null}
      </div>
      {count === 0 ? (
        <p className="text-sm text-ink-secondary">
          Nothing added yet. Search below and add at least {MIN_CONSTITUENTS} companies.
        </p>
      ) : (
        <ul className="flex flex-wrap gap-2" aria-label="Selected companies">
          {constituents.map((item) => {
            const blocked = !item.retained && !isSelectable(item.company);
            const stale = !isSelectable(item.company);
            return (
              <li key={item.id}>
                <Chip
                  onRemove={() => onRemove(item.id)}
                  removeLabel={`Remove ${item.company.name}`}
                  className={cn(stale && "border-warning", blocked && "bg-warning-subtle")}
                >
                  <button
                    type="button"
                    onClick={() => onOpenDetails(item.company)}
                    className="max-w-[14rem] truncate rounded-sm focus-ring"
                    title={stale ? (unselectableReason(item.company) ?? undefined) : undefined}
                  >
                    <span className="font-mono text-xs">{item.company.ticker}</span>{" "}
                    <span className="text-ink-secondary">{item.company.name}</span>
                  </button>
                </Chip>
              </li>
            );
          })}
        </ul>
      )}
      {count > 0 && missing > 0 ? (
        <p className="text-sm text-ink-secondary">
          Add {missing} more {missing === 1 ? "company" : "companies"} to continue.
        </p>
      ) : null}
    </section>
  );
}

/* ---------------------------------- result rows -------------------------------- */

function CompanyList({
  companies,
  selectedIds,
  full,
  onToggle,
  onOpen,
}: {
  companies: readonly BuilderCompany[];
  selectedIds: ReadonlySet<string>;
  full: boolean;
  onToggle: (company: BuilderCompany) => void;
  onOpen: (company: BuilderCompany) => void;
}) {
  return (
    <ul className="flex flex-col divide-y divide-line">
      {companies.map((company) => (
        <CompanyRow
          key={company.securityId}
          company={company}
          selected={selectedIds.has(company.securityId)}
          full={full}
          onToggle={onToggle}
          onOpen={onOpen}
        />
      ))}
    </ul>
  );
}

function CompanyRow({
  company,
  selected,
  full,
  onToggle,
  onOpen,
}: {
  company: BuilderCompany;
  selected: boolean;
  full: boolean;
  onToggle: (company: BuilderCompany) => void;
  onOpen: (company: BuilderCompany) => void;
}) {
  const reason = unselectableReason(company);
  const disabled = !selected && (reason !== null || full);
  return (
    <li className="flex items-center gap-3 py-2.5">
      <button
        type="button"
        onClick={() => onOpen(company)}
        className="-mx-1 flex min-w-0 flex-1 items-center gap-3 rounded-lg px-1 py-1 text-left focus-ring hover:bg-fill-hover"
        aria-label={`${company.name}, ${companyLine(company)}. Show details`}
      >
        <CompanyMonogram ticker={company.ticker} />
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-base font-medium text-ink">{company.name}</span>
          <span className="truncate text-sm text-ink-secondary">
            <span className="font-mono text-xs">{companyLine(company)}</span> ·{" "}
            {company.countryName}
          </span>
          {reason ? (
            <span className="text-xs text-warning">{reason}</span>
          ) : (
            <span className="text-xs text-ink-tertiary tabular-nums">
              {company.marketCap !== null
                ? `Market cap ${formatCompactCurrency(company.marketCap, company.currency)}`
                : "Market cap not available"}
            </span>
          )}
        </span>
      </button>
      <Button
        data-row-action
        size="sm"
        variant={selected ? "secondary" : "outline"}
        disabled={disabled}
        aria-pressed={selected}
        aria-label={selected ? `Remove ${company.name}` : `Add ${company.name}`}
        title={
          disabled
            ? (reason ?? `An index can hold at most ${MAX_CONSTITUENTS} companies.`)
            : undefined
        }
        onClick={() => onToggle(company)}
        className="min-h-11 min-w-11 shrink-0"
        leadingIcon={selected ? <Check /> : <Plus />}
      >
        <span className="max-sm:sr-only">{selected ? "Added" : "Add"}</span>
      </Button>
    </li>
  );
}

function ResultsSkeleton() {
  return (
    <ul aria-hidden className="flex flex-col divide-y divide-line">
      {Array.from({ length: 6 }, (_, index) => (
        <li key={index} className="flex items-center gap-3 py-3">
          <Skeleton className="size-10 rounded-md" />
          <div className="flex flex-1 flex-col gap-1.5">
            <Skeleton className="h-4 w-2/5" />
            <Skeleton className="h-3 w-3/5" />
          </div>
          <Skeleton className="h-9 w-16 rounded-lg" />
        </li>
      ))}
    </ul>
  );
}

/* ---------------------------------- company sheet ------------------------------ */

function Fact({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-xs text-ink-tertiary">{label}</dt>
      <dd className="text-sm text-ink">{value}</dd>
    </div>
  );
}

function CompanySheet({
  company,
  selected,
  full,
  isDemo,
  onToggle,
  onOpenChange,
}: {
  company: BuilderCompany | null;
  selected: boolean;
  full: boolean;
  isDemo: boolean;
  onToggle: (company: BuilderCompany) => void;
  onOpenChange: (open: boolean) => void;
}) {
  const reason = company ? unselectableReason(company) : null;
  return (
    <ResponsiveDialog open={company !== null} onOpenChange={onOpenChange}>
      <ResponsiveDialogContent>
        {company ? (
          <>
            <ResponsiveDialogHeader>
              <div className="flex items-center gap-3">
                <CompanyMonogram ticker={company.ticker} />
                <div className="flex min-w-0 flex-col">
                  <ResponsiveDialogTitle>{company.name}</ResponsiveDialogTitle>
                  <ResponsiveDialogDescription>
                    <span className="font-mono">{company.ticker}</span> · {company.exchangeName}
                  </ResponsiveDialogDescription>
                </div>
              </div>
            </ResponsiveDialogHeader>
            <ResponsiveDialogBody className="flex flex-col gap-4">
              {company.description ? (
                <p className="text-base text-ink-secondary">{company.description}</p>
              ) : null}
              <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
                <Fact label="Sector" value={company.sector} />
                <Fact label="Industry" value={company.industry || "—"} />
                <Fact label="Country" value={company.countryName} />
                <Fact label="Founded" value={company.foundedYear ?? "—"} />
                <Fact
                  label="Listed since"
                  value={company.listedSince ? formatDate(company.listedSince) : "—"}
                />
                <Fact
                  label="Market cap"
                  value={
                    <span className="inline-flex items-center gap-1.5 tabular-nums">
                      {company.marketCap !== null
                        ? formatCompactCurrency(company.marketCap, company.currency)
                        : "—"}
                      {isDemo && company.marketCap !== null ? (
                        <DataBadge kind="demo" short size="sm" />
                      ) : null}
                    </span>
                  }
                />
              </dl>
              {reason ? <p className="text-sm text-warning">{reason}</p> : null}
            </ResponsiveDialogBody>
            <ResponsiveDialogFooter>
              <Button asChild variant="ghost">
                <Link href={`/stocks/${company.symbol}`}>Company page</Link>
              </Button>
              <Button
                variant={selected ? "secondary" : "primary"}
                disabled={!selected && (reason !== null || full)}
                leadingIcon={selected ? <X /> : <Plus />}
                onClick={() => onToggle(company)}
              >
                {selected ? "Remove from index" : "Add to index"}
              </Button>
            </ResponsiveDialogFooter>
          </>
        ) : null}
      </ResponsiveDialogContent>
    </ResponsiveDialog>
  );
}

/* ----------------------------------- notes dialog ------------------------------ */

function NotesDialog({
  open,
  onOpenChange,
  constituents,
  onChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  constituents: readonly BuilderConstituent[];
  onChange: (securityId: string, rationale: string) => void;
}) {
  return (
    <ResponsiveDialog open={open} onOpenChange={onOpenChange}>
      <ResponsiveDialogContent>
        <ResponsiveDialogHeader>
          <ResponsiveDialogTitle>Why each company?</ResponsiveDialogTitle>
          <ResponsiveDialogDescription>
            Optional. One line per company, shown next to it on the index page.
          </ResponsiveDialogDescription>
        </ResponsiveDialogHeader>
        <ResponsiveDialogBody className="flex flex-col gap-4">
          {constituents.length === 0 ? (
            <p className="text-sm text-ink-secondary">Add companies first.</p>
          ) : (
            constituents.map((item) => (
              <Field
                key={item.id}
                label={`${item.company.name} (${item.company.ticker})`}
                optional
                error={
                  item.rationale.trim().length > RATIONALE_MAX
                    ? `Use at most ${RATIONALE_MAX} characters.`
                    : null
                }
              >
                <Input
                  value={item.rationale}
                  maxLength={RATIONALE_MAX}
                  placeholder="Why it belongs here"
                  onChange={(event) => onChange(item.id, event.target.value)}
                />
              </Field>
            ))
          )}
        </ResponsiveDialogBody>
        <ResponsiveDialogFooter>
          <Button onClick={() => onOpenChange(false)}>Done</Button>
        </ResponsiveDialogFooter>
      </ResponsiveDialogContent>
    </ResponsiveDialog>
  );
}
