import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { runIngest } from "@/lib/ingest/run";
import { runNumbersIngest, WEB_LOAD_YEARS } from "@/lib/ingest/numbers-run";
import { createSecClient } from "@/lib/sec/client";
import { conceptsUsedBy } from "@/metrics/engine";
import { retailProfile } from "@/metrics/profiles/retail";
import { createFakeClock } from "../../../tests/fake-clock";
import { createFakeStore } from "../../../tests/fake-store";

const fixtureText = (name: string) =>
  readFileSync(new URL(`../../../tests/fixtures/sec/${name}`, import.meta.url), "utf8");

const ROUTES: Record<string, string> = {
  "https://www.sec.gov/files/company_tickers.json": JSON.stringify({
    "0": { cik_str: 104169, ticker: "WMT", title: "Walmart Inc." },
  }),
  "https://data.sec.gov/submissions/CIK0000104169.json": fixtureText("submissions-wmt.json"),
  "https://data.sec.gov/api/xbrl/companyfacts/CIK0000104169.json": fixtureText("companyfacts-wmt-trimmed.json"),
};

/** Fake SEC answering by URL; anything else (including any 10-K document) is a 404. */
function fakeSec(routes: Record<string, string>) {
  const asked: string[] = [];
  const fetchFn: typeof fetch = async (input) => {
    const url = String(input);
    asked.push(url);
    const body = routes[url];
    return body !== undefined ? new Response(body) : new Response("not found", { status: 404 });
  };
  return { sec: createSecClient({ userAgent: "Test test@example.org", fetchFn, clock: createFakeClock() }), asked };
}

describe("runNumbersIngest", () => {
  it("stores the company, its recent 10-Ks (not downloaded), the profile's facts, ratios and red flags", async () => {
    const { sec, asked } = fakeSec(ROUTES);
    const store = createFakeStore();
    const result = await runNumbersIngest("WMT", 2025, { sec, store, now: () => "T", source: "web", visitor: "0123abcd0123abcd" });

    // Only the ticker list, submissions and company facts: no 10-K documents.
    expect(asked.every((u) => !u.includes("/Archives/"))).toBe(true);
    expect(result.secRequests).toBe(asked.length);

    expect(result).toMatchObject({ name: "Walmart Inc.", profile: "retail" });
    expect(result.tenKs).toBeGreaterThan(0);
    const filings = [...store.filings.values()];
    expect(filings.every((f) => f.fiscal_year > 2025 - WEB_LOAD_YEARS && f.fiscal_year <= 2025)).toBe(true);
    expect(filings.every((f) => f.storage_path === undefined || f.storage_path === null)).toBe(true);

    // Only concepts the retail profile (or split detection) reads.
    const kept = conceptsUsedBy(retailProfile);
    const facts = [...store.facts.values()];
    expect(facts.length).toBe(result.facts);
    expect(facts.length).toBeGreaterThan(0);
    expect(facts.every((f) => kept.has(f.concept))).toBe(true);

    expect(store.ratios.size).toBe(result.ratios);
    expect(store.runs.get(result.runId)).toMatchObject({
      status: "success",
      step: "red_flags",
      // The visitor key is logged so the per-visitor cap can count it.
      params: { mode: "numbers", source: "web", visitor: "0123abcd0123abcd", from: 2025 - WEB_LOAD_YEARS + 1, to: 2025 },
    });
  });

  it("lists older reports from the SEC's next page, for the year tiles", async () => {
    const older = JSON.stringify({
      accessionNumber: ["0000104169-22-000012"],
      filingDate: ["2022-03-18"],
      reportDate: ["2022-01-31"],
      form: ["10-K"],
      primaryDocument: ["wmt-20220131.htm"],
      isInlineXBRL: [1],
    });
    const { sec } = fakeSec({ ...ROUTES, "https://data.sec.gov/submissions/CIK0000104169-submissions-001.json": older });
    const store = createFakeStore();
    await runNumbersIngest("WMT", 2025, { sec, store, now: () => "T", source: "web" });
    expect([...store.filings.values()].map((f) => f.fiscal_year)).toContain(2021);
  });

  it("still loads the numbers when that older page can't be read, and logs it", async () => {
    const store = createFakeStore();
    const result = await runNumbersIngest("WMT", 2025, { sec: fakeSec(ROUTES).sec, store, now: () => "T", source: "web" });
    expect(result.facts).toBeGreaterThan(0);
    expect(store.runs.get(1)).toMatchObject({ status: "success", error: expect.stringMatching(/submissions-001\.json skipped/) });
  });

  it("computes the same ratios as a full run from fewer stored facts", async () => {
    // The trimmed fixture only has concepts the profile reads; add one it doesn't.
    const companyFacts = JSON.parse(ROUTES["https://data.sec.gov/api/xbrl/companyfacts/CIK0000104169.json"]!) as {
      facts: { "us-gaap": Record<string, unknown> };
    };
    companyFacts.facts["us-gaap"].AdvertisingExpense = companyFacts.facts["us-gaap"].CostOfRevenue;
    const routes = { ...ROUTES, "https://data.sec.gov/api/xbrl/companyfacts/CIK0000104169.json": JSON.stringify(companyFacts) };

    const full = createFakeStore();
    // Ratios cover every year with facts, whatever the window.
    await runIngest({ ticker: "WMT", fromYear: 2023, toYear: 2025 }, { sec: fakeSec(routes).sec, store: full, now: () => "T" }).catch(
      () => undefined, // the full run fails at the 10-K download step (404 here), after ratios are stored
    );
    const numbers = createFakeStore();
    await runNumbersIngest("WMT", 2025, { sec: fakeSec(routes).sec, store: numbers, now: () => "T", source: "web" });

    expect([...full.facts.values()].some((f) => f.concept === "us-gaap:AdvertisingExpense")).toBe(true);
    expect([...numbers.facts.values()].some((f) => f.concept === "us-gaap:AdvertisingExpense")).toBe(false);

    expect(numbers.facts.size).toBeLessThan(full.facts.size);
    const pick = (s: ReturnType<typeof createFakeStore>) =>
      [...s.ratios.values()].map((r) => `${r.fiscal_year}|${r.metric}|${r.status}|${r.value}`).sort();
    expect(pick(numbers)).toEqual(pick(full));
  });

  it("logs a failed run when the SEC has no financial data for the company", async () => {
    const routes = { ...ROUTES };
    delete routes["https://data.sec.gov/api/xbrl/companyfacts/CIK0000104169.json"];
    const store = createFakeStore();
    await expect(runNumbersIngest("WMT", 2025, { sec: fakeSec(routes).sec, store, now: () => "T", source: "web" })).rejects.toThrow(
      /HTTP 404/,
    );
    expect(store.runs.get(1)).toMatchObject({ status: "failed", step: "submissions" });
  });

  it("takes the year end from the newest report when the SEC leaves it empty (Alibaba)", async () => {
    const url = "https://data.sec.gov/submissions/CIK0000104169.json";
    const submissions = { ...(JSON.parse(ROUTES[url]!) as Record<string, unknown>), fiscalYearEnd: null };
    const store = createFakeStore();
    await runNumbersIngest("WMT", 2025, { sec: fakeSec({ ...ROUTES, [url]: JSON.stringify(submissions) }).sec, store, now: () => "T", source: "web" });
    expect([...store.companies.values()][0]).toMatchObject({ fiscal_year_end: "01-31" });
  });

  it("stops before storing anything for a fund with no 10-K, and logs why", async () => {
    const column = (values: unknown[]) => values;
    const routes = {
      "https://www.sec.gov/files/company_tickers.json": JSON.stringify({
        "0": { cik_str: 884394, ticker: "SPY", title: "SPDR S&P 500 ETF TRUST" },
      }),
      "https://data.sec.gov/submissions/CIK0000884394.json": JSON.stringify({
        cik: "0000884394",
        name: "SPDR S&P 500 ETF TRUST",
        tickers: ["SPY"],
        sic: "",
        fiscalYearEnd: "0930",
        filings: {
          recent: {
            accessionNumber: column(["0000884394-26-000001", "0000884394-25-000002"]),
            filingDate: column(["2026-01-15", "2025-12-01"]),
            reportDate: column(["2025-09-30", "2025-09-30"]),
            form: column(["N-CEN", "N-CSR"]),
            primaryDocument: column(["a.htm", "b.htm"]),
            isInlineXBRL: column([0, 0]),
          },
          files: [],
        },
      }),
    };
    const { sec, asked } = fakeSec(routes);
    const store = createFakeStore();
    await expect(runNumbersIngest("SPY", 2025, { sec, store, now: () => "T", source: "web" })).rejects.toThrow(/is a fund or trust/);
    expect(store.companies.size).toBe(0);
    expect(asked.some((u) => u.includes("companyfacts"))).toBe(false);
    expect(store.runs.get(1)?.error).toMatch(/^no_annual_report: SPDR S&P 500 ETF TRUST is a fund/);
  });
});
