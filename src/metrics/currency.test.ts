import { describe, expect, it } from "vitest";
import { inCurrency, reportingCurrency } from "./currency.ts";
import { computeRatios } from "./engine.ts";
import { genericProfile } from "./profiles/generic.ts";
import type { Fact } from "./resolve.ts";

const fact = (unit: string, fiscalYear: number): Fact => ({
  concept: "us-gaap:Revenues",
  unit,
  periodStart: null,
  periodEnd: `${fiscalYear}-12-31`,
  fiscalYear,
  value: 1,
});

describe("reportingCurrency", () => {
  it("is the currency most amounts use in the latest year, ignoring shares and per-share units", () => {
    const facts = [fact("CAD", 2025), fact("CAD", 2025), fact("USD", 2025), fact("shares", 2025), fact("CAD/shares", 2025)];
    expect(reportingCurrency(facts)).toBe("CAD");
  });

  it("follows a switch of currency: the latest year decides", () => {
    expect(reportingCurrency([fact("EUR", 2023), fact("EUR", 2023), fact("EUR", 2024), fact("USD", 2025)])).toBe("USD");
  });

  it("takes the home currency when a dollar conversion covers every amount (PDD, or TSMC's newest year alone)", () => {
    expect(reportingCurrency([fact("CNY", 2025), fact("USD", 2025), fact("CNY", 2024), fact("USD", 2024)])).toBe("CNY");
  });

  it("is USD without any amounts", () => {
    expect(reportingCurrency([])).toBe("USD");
    expect(reportingCurrency([fact("shares", 2025)])).toBe("USD");
  });
});

describe("inCurrency", () => {
  it("swaps USD for the reporting currency in money units only", () => {
    expect(inCurrency("USD", "CAD")).toBe("CAD");
    expect(inCurrency("USD/shares", "CAD")).toBe("CAD/shares");
    expect(inCurrency("shares", "CAD")).toBe("shares");
    expect(inCurrency("USD/shares", "USD")).toBe("USD/shares");
  });
});

describe("ratios in another currency", () => {
  it("reads a Canadian-dollar company's amounts and computes its ratios", () => {
    const duration = (concept: string, value: number): Fact => ({
      concept: `us-gaap:${concept}`,
      unit: "CAD",
      periodStart: "2025-01-01",
      periodEnd: "2025-12-31",
      fiscalYear: 2025,
      value,
    });
    const facts = [duration("Revenues", 50_000), duration("NetIncomeLoss", 5_000)];
    const margin = computeRatios(facts, genericProfile).find((r) => r.metric === "net_margin");
    expect(margin).toMatchObject({ status: "ok", value: 0.1 });
  });
});
