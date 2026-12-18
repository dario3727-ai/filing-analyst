/**
 * Ingest step 3: facts + sector profile → ratios, for every fiscal year.
 * A profile id with no definition (only possible for rows stored before
 * 2026-12-18) gets the generic profile with a label on every result.
 */
import { computeRatios, type RatioResult } from "../../metrics/engine.ts";
import { getProfile } from "../../metrics/profiles/index.ts";
import { genericProfile } from "../../metrics/profiles/generic.ts";
import type { Fact } from "../../metrics/resolve.ts";
import type { SectorProfile } from "../../metrics/types.ts";
import type { IngestStore } from "./store.ts";

export const CRASH_TEST_LABEL = "No profile for this company's sector; generic metrics applied";

export interface RatiosStepResult {
  profile: string;
  crashTest: boolean;
  stored: number;
  /** Rows for metrics the profile no longer defines, deleted. */
  removed: number;
  ok: number;
  notApplicable: number;
  /** Count of not-applicable results per reason, for the run summary. */
  reasons: Record<string, number>;
  /** Passed on to the red-flag step. */
  results: RatioResult[];
  profileUsed: SectorProfile;
}

export async function ingestRatios(
  store: IngestStore,
  companyId: number,
  sectorProfile: string,
  facts: readonly Fact[],
  now: () => string,
): Promise<RatiosStepResult> {
  const own = getProfile(sectorProfile);
  const profile = own ?? genericProfile;
  const results = computeRatios(facts, profile, own ? {} : { appliedLabel: CRASH_TEST_LABEL });

  const computedAt = now();
  const stored = await store.upsertRatios(
    results.map((r) => ({
      company_id: companyId,
      fiscal_year: r.fiscalYear,
      metric: r.metric,
      status: r.status,
      value: r.value,
      reason: r.reason,
      inputs: r.inputs,
      profile: profile.id,
      computed_at: computedAt,
    })),
  );

  const removed = await store.deleteRatiosExcept(
    companyId,
    profile.metrics.map((m) => m.id),
  );

  const reasons: Record<string, number> = {};
  for (const r of results) {
    if (r.reason !== null) {
      // Group "No inventory reported for FY2019" and "...FY2020" together.
      const general = r.reason.replace(/FY\d{4}/g, "FYxxxx");
      reasons[general] = (reasons[general] ?? 0) + 1;
    }
  }
  const ok = results.filter((r) => r.status === "ok").length;
  return {
    profile: profile.id,
    crashTest: own === undefined,
    stored,
    removed,
    ok,
    notApplicable: results.length - ok,
    reasons,
    results,
    profileUsed: profile,
  };
}
