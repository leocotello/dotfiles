import type { NextRequest } from "next/server";

import { getCurrentUser } from "@/lib/auth";
import { can } from "@/lib/billing";
import { getIndexCard, getIndexCsv } from "@/lib/indices";
import type { IndexCsvKind } from "@/lib/indices/types";

const KINDS: readonly IndexCsvKind[] = ["constituents", "values"];

const NOT_FOUND = () =>
  new Response("Not found", {
    status: 404,
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "private, no-store" },
  });

/** `# `-prefixed lines most spreadsheet tools skip or show as notes above the header row. */
function preamble(
  kind: IndexCsvKind,
  info: { name: string; source: string; isDemo: boolean; asOf: string | null },
): string {
  const lines = [
    `${info.name}: ${kind === "values" ? "daily index values" : "companies and weights"}${info.asOf ? `, as of ${info.asOf}` : ""}`,
    `Data source: ${info.source}${info.isDemo ? " (DEMO DATA: simulated prices for illustration, not real market data)" : ""}`,
    kind === "values"
      ? "price_return_level = price return (price changes only); total_return_level = total return (dividends reinvested). Base value 1000 on the start date."
      : "change_1d_pct is the latest one-day price change; price and market_cap are in each company's trading currency (price_currency).",
    kind === "values"
      ? "Rows marked track_record=backtest are a hypothetical backtest from before the index was published."
      : "target_weight_pct is the weight the method assigns at each rebalance; current_weight_pct has drifted with prices since.",
    "A user-created thematic basket for tracking ideas: not a fund, not an investable product and not investment advice.",
  ];
  return lines.map((line) => `# ${line.replace(/[\r\n]+/g, " ")}`).join("\r\n") + "\r\n";
}

/**
 * GET /api/indices/<slug>/csv?kind=constituents|values — the index as CSV for whoever may see it
 * (404 otherwise, the same as a missing index). Gated through the billing entitlements; every plan
 * is entitled today.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const kind = request.nextUrl.searchParams.get("kind") ?? "constituents";
  if (!KINDS.includes(kind as IndexCsvKind)) {
    return new Response("Unknown kind. Use kind=constituents or kind=values.", {
      status: 400,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  }

  const user = await getCurrentUser();
  const viewer = user ? { id: user.id } : null;
  const [csv, card] = await Promise.all([
    getIndexCsv(slug, viewer, kind as IndexCsvKind),
    getIndexCard(slug, viewer),
  ]);
  if (!csv || !card) return NOT_FOUND();

  if (!can(user, "export")) {
    return new Response("Exports are not included in your plan.", {
      status: 403,
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "private, no-store",
      },
    });
  }

  const body =
    preamble(kind as IndexCsvKind, {
      name: card.name,
      source: card.provenance.source,
      isDemo: card.provenance.isDemo,
      asOf: card.stats?.asOf ?? null,
    }) + csv.content;
  const filename = csv.filename.replace(/[^A-Za-z0-9._-]/g, "-");

  return new Response(body, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "private, no-store",
      "X-Robots-Tag": "noindex",
    },
  });
}
