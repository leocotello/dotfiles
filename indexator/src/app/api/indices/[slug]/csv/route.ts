import type { NextRequest } from "next/server";

import { getCurrentUser } from "@/lib/auth";
import { can } from "@/lib/billing";
import { getIndexCsv } from "@/lib/indices";
import type { IndexCsvKind } from "@/lib/indices/types";

const KINDS: readonly IndexCsvKind[] = ["constituents", "values"];

const NOT_FOUND = () =>
  new Response("Not found", {
    status: 404,
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "private, no-store" },
  });

/**
 * GET /api/indices/<slug>/csv?kind=constituents|values — the index as CSV for whoever may see it
 * (404 otherwise, the same as a missing index). Gated through the billing entitlements; every plan
 * is entitled today.
 *
 * The whole file, its explanatory `# ` lines included, is built by `getIndexCsv`, where every
 * cell goes through the same formula guard: nothing user-supplied is added here.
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
  const csv = await getIndexCsv(slug, user ? { id: user.id } : null, kind as IndexCsvKind);
  if (!csv) return NOT_FOUND();

  if (!can(user, "export")) {
    return new Response("Exports are not included in your plan.", {
      status: 403,
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "private, no-store",
      },
    });
  }

  const filename = csv.filename.replace(/[^A-Za-z0-9._-]/g, "-");
  return new Response(csv.content, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "private, no-store",
      "X-Robots-Tag": "noindex",
    },
  });
}
