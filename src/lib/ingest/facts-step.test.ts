import { describe, expect, it } from "vitest";
import { createSecClient } from "../sec/client.ts";
import type { TenK } from "../sec/submissions.ts";
import { createFakeClock } from "../../../tests/fake-clock";
import { createFakeStore } from "../../../tests/fake-store";
import { ingestCompanyFacts } from "./facts-step.ts";

const FACTS_URL = "https://data.sec.gov/api/xbrl/companyfacts/CIK0001046179.json";
const INSTANCE = "https://www.sec.gov/Archives/edgar/data/1046179/000104617926000100/tsm-20251231_htm.xml";
const report = (year: number, accessionNumber: string): TenK => ({
  form: "20-F",
  accessionNumber,
  fiscalYear: year,
  periodEnd: `${year}-12-31`,
  filedAt: `${year + 1}-04-16`,
  primaryDocument: `tsm-${year}1231.htm`,
});
const reports = [report(2024, "0001046179-25-000050"), report(2025, "0001046179-26-000100")];
const revenue = (year: number, val: number, form = "20-F") => ({
  start: `${year}-01-01`, end: `${year}-12-31`, val, accn: `0001046179-${year - 1999}-000050`, form, filed: `${year + 1}-04-16`,
});
const companyFacts = (rows: unknown[]) =>
  JSON.stringify({ cik: 1046179, entityName: "TSMC", facts: { "ifrs-full": { Revenue: { units: { TWD: rows } } } } });
const instance = `<xbrl><context id="c-1"><period><startDate>2025-01-01</startDate><endDate>2025-12-31</endDate></period></context>
<unit id="twd"><measure>iso4217:TWD</measure></unit>
<ifrs-full:Revenue contextRef="c-1" decimals="-5" unitRef="twd">3809</ifrs-full:Revenue></xbrl>`;

function setup(routes: Record<string, string>) {
  const asked: string[] = [];
  const fetchFn: typeof fetch = async (input) => {
    asked.push(String(input));
    const body = routes[String(input)];
    return body === undefined ? new Response("not found", { status: 404 }) : new Response(body);
  };
  return { sec: createSecClient({ userAgent: "Test test@example.org", fetchFn, clock: createFakeClock() }), asked, store: createFakeStore() };
}
const only = new Set(["ifrs-full:Revenue"]);

describe("ingestCompanyFacts, newest annual report missing from the SEC's file", () => {
  it("reads it from the filing's own XBRL, once", async () => {
    const { sec, asked, store } = setup({ [FACTS_URL]: companyFacts([revenue(2024, 2894)]), [INSTANCE]: instance });
    const first = await ingestCompanyFacts(sec, store, 1, "0001046179", only, reports);
    expect(first).toMatchObject({ filledYear: 2025, warnings: [] });
    expect(first.facts.map((f) => [f.fiscalYear, f.value])).toEqual([[2024, 2894], [2025, 3809]]);
    // A weekly refresh takes the stored figures instead of downloading the file again.
    const second = await ingestCompanyFacts(sec, store, 1, "0001046179", only, reports);
    expect(second.facts).toEqual(first.facts);
    expect(asked.filter((u) => u === INSTANCE)).toHaveLength(1);
  });

  it("doesn't touch the filing when the SEC's file has the year", async () => {
    const { sec, asked, store } = setup({ [FACTS_URL]: companyFacts([revenue(2024, 2894), revenue(2025, 3809)]) });
    expect(await ingestCompanyFacts(sec, store, 1, "0001046179", only, reports)).toMatchObject({ filledYear: null, warnings: [] });
    expect(asked).toEqual([FACTS_URL]);
  });

  it("keeps the older years and warns when the filing's file can't be read", async () => {
    const { sec, store } = setup({ [FACTS_URL]: companyFacts([revenue(2024, 2894)]) });
    const result = await ingestCompanyFacts(sec, store, 1, "0001046179", only, reports);
    expect(result.facts).toHaveLength(1);
    expect(result.filledYear).toBeNull();
    expect(result.warnings[0]).toMatch(/^FY2025 figures missing .*404/);
  });

  it("still fails when the SEC has neither file", async () => {
    const { sec, store } = setup({});
    await expect(ingestCompanyFacts(sec, store, 1, "0001046179", only, reports)).rejects.toThrow(/HTTP 404/);
  });

  it("uses 6-K figures for a listed annual report's year (Canadian National)", async () => {
    const { sec, store } = setup({ [FACTS_URL]: companyFacts([revenue(2024, 1, "6-K"), revenue(2025, 2, "6-K")]) });
    const result = await ingestCompanyFacts(sec, store, 1, "0001046179", only, reports);
    expect(result.facts.map((f) => f.value)).toEqual([1, 2]);
  });
});
