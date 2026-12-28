/**
 * GET /api/companies/DE/plan
 * What the company still needs before its page opens (prepare/plan.ts):
 * numbers, reports, comparisons, intro. Reads only, with the publishable
 * key; the loads themselves are the POST routes beside this one.
 */
import { NOT_LOADED } from "@/lib/prepare/plan";
import { parseTicker } from "@/lib/web/filing-choices";
import { readLoadPlan } from "@/lib/web/queries";

export async function GET(_request: Request, { params }: { params: Promise<{ ticker: string }> }): Promise<Response> {
  const ticker = parseTicker((await params).ticker);
  if (ticker === undefined) return Response.json({ message: "Not a ticker." }, { status: 404 });
  try {
    return Response.json((await readLoadPlan(ticker)) ?? NOT_LOADED, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    console.error("plan:", error instanceof Error ? error.message : error);
    return Response.json({ message: "Couldn't read what this company needs." }, { status: 500 });
  }
}
