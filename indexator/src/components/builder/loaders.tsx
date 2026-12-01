import "server-only";

import { notFound, redirect } from "next/navigation";

import { requireUser } from "@/lib/auth";
import type { UserPreferences } from "@/lib/domain/preferences";
import { findVisibleIndexById, getIndexCard, getIndexForEdit } from "@/lib/indices";
import type { IndexEditData } from "@/lib/indices/types";

import { Builder, BuilderHost } from "./builder";
import { DuplicateStarter } from "./duplicate-starter";
import { loadBuilderCompanies, loadBuilderCompanyBySymbol, loadBuilderReference } from "./server";
import { blankState, builderReducer, stateFromEditData } from "./state";

type RawParams = Record<string, string | string[] | undefined>;

function single(value: string | string[] | undefined): string | null {
  const first = Array.isArray(value) ? value[0] : value;
  return first?.trim() ? first.trim() : null;
}

function currentPath(path: string, params: RawParams): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    const first = single(value);
    if (first) query.set(key, first);
  }
  const text = query.toString();
  return text ? `${path}?${text}` : path;
}

/** The creator's own defaults from Settings; they apply to a brand-new index only. */
type NewIndexDefaults = Pick<UserPreferences, "displayCurrency" | "defaultReturnType">;

async function wizardFor(
  data: IndexEditData | null,
  addSymbol: string | null = null,
  defaults: NewIndexDefaults | null = null,
) {
  const [reference, companies, added] = await Promise.all([
    loadBuilderReference(),
    loadBuilderCompanies(data?.constituents.map((member) => member.securityId) ?? []),
    !data && addSymbol ? loadBuilderCompanyBySymbol(addSymbol) : null,
  ]);
  if (!data) {
    const blank = {
      ...blankState(reference.today),
      ...(defaults
        ? { currency: defaults.displayCurrency, defaultReturnType: defaults.defaultReturnType }
        : null),
    };
    // The reducer ignores a company that cannot be added (an ETF or one no longer trading).
    const initial = added ? builderReducer(blank, { type: "addCompany", company: added }) : blank;
    return { reference, initial, dropped: [] as string[] };
  }
  const { state, dropped } = stateFromEditData(data, companies);
  return { reference, initial: state, dropped };
}

/**
 * `/create`, `/create?draft=<id>` and `/create?from=<slug>`: a new index, a draft being resumed,
 * or a duplicate being started. `/create?add=<TICKER.MIC>` starts a new index with that company
 * already selected (ignored when the symbol is unknown or the company cannot be added). Signed-out visitors go to sign-in and come back here.
 */
export async function CreateBuilderLoader({ searchParams }: { searchParams: Promise<RawParams> }) {
  const params = await searchParams;
  const user = await requireUser(currentPath("/create", params));
  const viewer = { id: user.id };

  const from = single(params.from);
  if (from) {
    const source = await getIndexCard(from, viewer);
    if (!source) notFound();
    return (
      <DuplicateStarter
        slug={source.slug}
        name={source.name}
        creator={source.creator.username}
        icon={source.icon}
        color={source.color}
      />
    );
  }

  const draftId = single(params.draft);
  let data: IndexEditData | null = null;
  if (draftId) {
    const row = await findVisibleIndexById(draftId, viewer);
    if (!row || row.ownerId !== user.id) notFound();
    if (row.status === "published") {
      // Reached right after publishing (the page refreshes) or from an old link to the draft. The
      // host keeps the success screen the wizard already shows, rather than remounting it.
      return (
        <BuilderHost
          published={{
            id: row.id,
            slug: row.slug,
            name: row.name,
            tagline: row.tagline,
            visibility: row.visibility,
            icon: row.icon,
            color: row.color,
          }}
        />
      );
    }
    data = await getIndexForEdit(row.slug, user.id);
    if (!data) notFound();
  }

  const { reference, initial, dropped } = await wizardFor(
    data,
    single(params.add),
    user.preferences,
  );
  return (
    <BuilderHost initialState={initial} original={null} reference={reference} dropped={dropped} />
  );
}

/** `/i/<slug>/edit`: the owner's wizard for a published index. Anyone else gets a 404. */
export async function EditBuilderLoader({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const user = await requireUser(`/i/${encodeURIComponent(slug)}/edit`);
  const data = await getIndexForEdit(slug, user.id);
  if (!data) notFound();
  if (data.status === "draft") redirect(`/create?draft=${data.id}`);

  const { reference, initial, dropped } = await wizardFor(data);
  return (
    <Builder
      key={initial.id ?? slug}
      initialState={initial}
      original={initial}
      reference={reference}
      dropped={dropped}
    />
  );
}
