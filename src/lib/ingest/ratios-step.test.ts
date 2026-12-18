import { describe, expect, it } from "vitest";
import { ingestRatios } from "@/lib/ingest/ratios-step";
import { genericProfile } from "@/metrics/profiles/generic";
import { createFakeStore } from "../../../tests/fake-store";

const fact = (concept: string, fiscalYear: number, value: number) => ({
  concept: `us-gaap:${concept}`,
  unit: "USD",
  periodStart: `${fiscalYear - 1}-12-01`,
  periodEnd: `${fiscalYear}-11-30`,
  fiscalYear,
  value,
});

describe("ingestRatios", () => {
  it("uses the company's profile and removes rows for metrics it no longer defines", async () => {
    const store = createFakeStore();
    // Left over from the retail crash test: not a generic metric.
    await store.upsertRatios([
      {
        company_id: 7,
        fiscal_year: 2024,
        metric: "days_inventory_outstanding",
        status: "not_applicable",
        value: null,
        reason: "No inventory reported for FY2024",
        inputs: { values: {}, notes: [] },
        profile: "retail",
        computed_at: "2026-11-24T00:00:00Z",
      },
    ]);
    const facts = [fact("Revenues", 2023, 100), fact("Revenues", 2024, 110), fact("NetIncomeLoss", 2024, 11)];

    const result = await ingestRatios(store, 7, "generic", facts, () => "2026-12-18T00:00:00Z");

    expect(result).toMatchObject({ profile: "generic", crashTest: false, removed: 1 });
    const metrics = new Set([...store.ratios.values()].map((r) => r.metric));
    expect(metrics.has("days_inventory_outstanding")).toBe(false);
    expect(metrics).toEqual(new Set(genericProfile.metrics.map((m) => m.id)));
    const netMargin = [...store.ratios.values()].find((r) => r.metric === "net_margin" && r.fiscal_year === 2024);
    expect(netMargin?.value).toBeCloseTo(0.1);
  });

  it("falls back to the generic profile, labeled, for a profile id it doesn't know", async () => {
    const result = await ingestRatios(createFakeStore(), 7, "unprofiled", [fact("Revenues", 2024, 1)], () => "t");
    expect(result).toMatchObject({ profile: "generic", crashTest: true });
    expect(result.results[0]?.inputs.notes).toContain("No profile for this company's sector; generic metrics applied");
  });
});
