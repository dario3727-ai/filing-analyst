/**
 * Database reads for the web pages. Runs on the server (Server Components)
 * with the publishable key, which RLS limits to reading; the secret key is
 * never used by the web app. No SEC or AI calls: pages only read what
 * `npm run ingest` already stored.
 *
 * supabase-js without generated types returns untyped rows, so each query
 * casts to a row interface matching its `select(...)`. Generating database
 * types is a later improvement.
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Fact } from "../../metrics/resolve.ts";
import { isStale } from "../ingest/web-load.ts";
import type { IntroFiling, IntroRow } from "../intro/state.ts";
import { introConfig } from "../intro/web-intro-load.ts";
import { loadPlan, type LoadPlan } from "../prepare/plan.ts";
import { textLoadConfig } from "../text-load/web-text-load.ts";
import type { RatioRow, RedFlagRow } from "./report.ts";
import { choosePair, yearPairs, type YearPair } from "./risk-pairs.ts";
import type { RiskChangeRecord } from "./risk-view.ts";
import { displayName } from "./company-name.ts";
import type { FeaturedCandidate } from "./featured.ts";
import { numberYears, selectableYears, type YearRange } from "./years.ts";

/** Hard cap on paged fact reads: 10 pages × 1,000 rows. */
const FACT_PAGE_SIZE = 1000;
const MAX_FACT_PAGES = 10;

function db(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) throw new Error("Supabase URL or publishable key missing (run npm run check:env)");
  return createClient(url, key, { auth: { persistSession: false } });
}

function check<T>(result: { data: T; error: { message: string } | null }, what: string): T {
  if (result.error) throw new Error(`Reading ${what} failed: ${result.error.message}`);
  return result.data;
}

/** Every loaded company and how ready its text is, for the landing page's buttons (featured.ts). */
export async function listFeaturedCandidates(): Promise<FeaturedCandidate[]> {
  // Not companies whose ticker was given to another (stored as CIK…, supabase-store.ts).
  const rows = check(
    await db()
      .from("companies")
      .select("ticker, name, filings(fiscal_year, status), company_intros(status), risk_changes(from_year)")
      .not("ticker", "like", "CIK%")
      // The first change of each stored comparison: one small row per pair of years.
      .eq("risk_changes.position", 0),
    "companies",
  ) as unknown as {
    ticker: string;
    name: string;
    filings: { fiscal_year: number; status: string }[];
    company_intros: { status: string }[];
    risk_changes: { from_year: number }[];
  }[];
  return rows.map((c) => {
    const inUse = selectableYears(c.filings.filter((f) => f.status === "embedded").map((f) => f.fiscal_year));
    const compared = new Set(c.risk_changes.map((r) => r.from_year));
    return {
      ticker: c.ticker,
      name: c.name,
      searchable: inUse.length,
      uncompared: yearPairs(inUse).filter((p) => !compared.has(p.from)).length,
      hasIntro: c.company_intros.some((i) => i.status === "written"),
    };
  });
}

export interface SecTickerRow {
  ticker: string;
  name: string;
  cik: string;
}

/** A ticker from the SEC's list (sec_tickers), loaded or not; null when the SEC doesn't list it. */
export async function findSecTicker(ticker: string): Promise<SecTickerRow | null> {
  const t = ticker.trim().toUpperCase();
  if (!/^[A-Z0-9.-]{1,10}$/.test(t)) return null;
  const row = check(
    await db().from("sec_tickers").select("ticker, name, cik").eq("ticker", t).maybeSingle(),
    "SEC ticker",
  ) as unknown as SecTickerRow | null;
  return row && { ...row, name: displayName(row.name, row.ticker) };
}

/** A ticker the SEC lists today for this CIK (the first, for companies with several share classes). */
export async function secTickerForCik(cik: string): Promise<string | null> {
  const rows = check(
    await db().from("sec_tickers").select("ticker").eq("cik", cik).order("ticker").limit(1),
    "SEC ticker",
  ) as unknown as { ticker: string }[];
  return rows[0]?.ticker ?? null;
}

export interface CompanyRow {
  id: number;
  cik: string;
  ticker: string;
  name: string;
  sic_code: string | null;
  sector_profile: string;
  fiscal_year_end: string | null;
}

export interface FilingWithSections {
  id: number;
  accession_no: string;
  form: string;
  fiscal_year: number;
  period_end: string;
  filed_at: string;
  primary_document: string;
  storage_path: string | null;
  status: string;
  sections: { item: string; title: string; page_start: number; page_end: number; word_count: number }[];
  /** Passages stored for this filing (counted for downloaded filings only). */
  passages: number | null;
}

export interface FactRow {
  concept: string;
  unit: string;
  value: number;
  period_start: string | null;
  period_end: string;
  fiscal_year: number;
  accession_no: string;
}

export interface ReportData {
  company: CompanyRow;
  /** Up to 10 fiscal years the numbers tables can show, oldest first (the page shows the latest 3 by default). */
  numberYears: number[];
  /** Fiscal years Ask the filings and the risk factor changes cover, oldest first: the latest unbroken run of downloaded reports. */
  textYears: number[];
  filings: FilingWithSections[];
  /** Facts for the number years. */
  facts: FactRow[];
  ratios: RatioRow[];
  redFlags: RedFlagRow[];
  /** Earliest and latest fiscal year with any stored XBRL fact. */
  factYears: { first: number; last: number } | null;
  totalFacts: number;
  /** The two years whose Risk Factors comparison is shown; null with fewer than two text years. */
  changesPair: YearPair | null;
  /** Pairs of text years with no comparison stored yet. */
  uncompared: YearPair[];
  /** The changes between the two years of `changesPair`. */
  riskChanges: RiskChangeRecord[];
  /** What website comparisons of those years actually cost (comparison_costs view). */
  comparisonCosts: ComparisonCost[];
  /** The company intro, one row per annual report it was written from. */
  intros: IntroRow[];
  /** When the numbers were last computed (newest ratio); null without any. */
  numbersUpdatedAt: string | null;
  /** Numbers a week old or more, which the page asks the server to refresh. */
  numbersStale: boolean;
  /** What has to be loaded before the page opens. */
  plan: LoadPlan;
}

export interface ComparisonCost {
  from_year: number;
  to_year: number;
  model: string | null;
  summaries: number;
  cost_usd: number | null;
}

/** Facts in the range, paged because the API returns at most 1,000 rows per request. */
async function factsInRange(client: SupabaseClient, companyId: number, range: YearRange): Promise<FactRow[]> {
  const all: FactRow[] = [];
  for (let page = 0; page < MAX_FACT_PAGES; page++) {
    const from = page * FACT_PAGE_SIZE;
    const rows = check(
      await client
        .from("financial_facts")
        .select("concept, unit, value, period_start, period_end, fiscal_year, accession_no")
        .eq("company_id", companyId)
        .gte("fiscal_year", range.from)
        .lte("fiscal_year", range.to)
        .order("id")
        .range(from, from + FACT_PAGE_SIZE - 1),
      "facts",
    ) as unknown as FactRow[];
    // numeric columns can arrive as strings; make them numbers once, here.
    all.push(...rows.map((r) => ({ ...r, value: Number(r.value) })));
    if (rows.length < FACT_PAGE_SIZE) return all;
  }
  throw new Error(`More than ${MAX_FACT_PAGES * FACT_PAGE_SIZE} facts in the range; raise the cap deliberately.`);
}

/**
 * Everything the results page shows for one company; null if the ticker isn't loaded.
 * `changesParam` is ?changes= (risk-pairs.ts), which comparison to show.
 *
 * A company is found by its CIK when the SEC lists the ticker (`secCik`), so
 * a company loaded under an old ticker is found under its new one, and a
 * reused ticker never shows the previous owner (decisions 2026-12-19). The
 * ticker is then shown as the SEC lists it today. Without an SEC listing
 * (delisted), the stored ticker is used.
 */
export async function loadReport(ticker: string, secCik?: string, changesParam?: unknown): Promise<ReportData | null> {
  const client = db();
  const t = ticker.toUpperCase();
  const found = check(
    await client
      .from("companies")
      .select("id, cik, ticker, name, sic_code, sector_profile, fiscal_year_end")
      .eq(secCik ? "cik" : "ticker", secCik ?? t)
      .maybeSingle(),
    "company",
  ) as unknown as CompanyRow | null;
  if (!found) return null;
  const shownTicker = secCik ? t : found.ticker;
  const company = { ...found, ticker: shownTicker, name: displayName(found.name, shownTicker) };

  const filingRows = check(
    await client
      .from("filings")
      .select(
        "id, accession_no, form, fiscal_year, period_end, filed_at, primary_document, storage_path, status, sections(item, title, page_start, page_end, word_count)",
      )
      .eq("company_id", company.id)
      .order("fiscal_year", { ascending: false }),
    "filings",
  ) as unknown as Omit<FilingWithSections, "passages">[];

  // Searchable only once embedded: a report can be stored just for the intro (intro/run.ts), or be unreadable ("failed").
  const text = selectableYears(filingRows.filter((f) => f.status === "embedded").map((f) => f.fiscal_year));
  const textRange: YearRange | null = text.length > 0 ? { from: text[0]!, to: text.at(-1)! } : null;

  // Only the chosen comparison is loaded; the others are just checked for being there.
  const changesPair = choosePair(text, changesParam);
  const pairs = yearPairs(text);

  const countFacts = client.from("financial_facts").select("id", { count: "exact", head: true }).eq("company_id", company.id);
  const yearEdge = (ascending: boolean) =>
    client.from("financial_facts").select("fiscal_year").eq("company_id", company.id).order("fiscal_year", { ascending }).limit(1);
  const countPassages = (filingId: number) =>
    client.from("chunks").select("id", { count: "exact", head: true }).eq("filing_id", filingId);

  // The number years depend on the newest and oldest fact years, so those come first.
  const [total, first, last] = await Promise.all([countFacts, yearEdge(true), yearEdge(false)]);
  const firstYear = (first.data as { fiscal_year: number }[] | null)?.[0]?.fiscal_year;
  const lastYear = (last.data as { fiscal_year: number }[] | null)?.[0]?.fiscal_year;
  const factYears = firstYear !== undefined && lastYear !== undefined ? { first: firstYear, last: lastYear } : null;
  const numbers = numberYears(factYears);
  const range: YearRange | null = numbers.length > 0 ? { from: numbers[0]!, to: numbers.at(-1)! } : null;

  const [facts, ratios, redFlags, passages, riskChanges, newestRatio, comparisonCosts, intros, stored] = await Promise.all([
    range ? factsInRange(client, company.id, range) : Promise.resolve([]),
    range
      ? client
          .from("ratios")
          .select("fiscal_year, metric, status, value, reason, inputs")
          .eq("company_id", company.id)
          .gte("fiscal_year", range.from)
          .lte("fiscal_year", range.to)
          .then((r) => check(r, "ratios") as unknown as RatioRow[])
      : Promise.resolve([]),
    range
      ? client
          .from("red_flags")
          .select("fiscal_year, rule, detail, evidence")
          .eq("company_id", company.id)
          .gte("fiscal_year", range.from)
          .lte("fiscal_year", range.to)
          .then((r) => check(r, "red flags") as unknown as RedFlagRow[])
      : Promise.resolve([]),
    Promise.all(filingRows.map((f) => (f.storage_path !== null ? countPassages(f.id).then((r) => r.count ?? 0) : Promise.resolve(null)))),
    changesPair
      ? client
          .from("risk_changes")
          .select(
            "from_year, to_year, position, kind, category, old_title, new_title, old_text, new_text, diff, words_added, words_removed, numbers_only, summary, materiality",
          )
          .eq("company_id", company.id)
          .eq("from_year", changesPair.from)
          .eq("to_year", changesPair.to)
          .order("position")
          .then((r) => check(r, "risk changes") as unknown as RiskChangeRecord[])
      : Promise.resolve([]),
    client
      .from("ratios")
      .select("computed_at")
      .eq("company_id", company.id)
      .order("computed_at", { ascending: false })
      .limit(1)
      .then((r) => check(r, "ratio dates") as unknown as { computed_at: string }[]),
    textRange
      ? client
          .from("comparison_costs")
          .select("from_year, to_year, model, summaries, cost_usd")
          .eq("company_id", company.id)
          .gte("from_year", textRange.from)
          .lte("to_year", textRange.to)
          .then((r) =>
            (check(r, "comparison costs") as unknown as ComparisonCost[]).map((c) => ({ ...c, cost_usd: c.cost_usd === null ? null : Number(c.cost_usd) })),
          )
      : Promise.resolve([] as ComparisonCost[]),
    client
      .from("company_intros")
      .select("filing_id, status, sentences")
      .eq("company_id", company.id)
      .then((r) => check(r, "introductions") as unknown as IntroRow[]),
    storedChanges(client, company.id, pairs),
  ]);

  const updatedAt = newestRatio[0]?.computed_at ?? null;
  const uncompared = uncomparedPairs(pairs, stored, comparisonCosts);
  return {
    company,
    numberYears: numbers,
    textYears: text,
    filings: filingRows.map((f, i) => ({ ...f, passages: passages[i] ?? null })),
    facts,
    ratios: ratios.map((r) => ({ ...r, value: r.value === null ? null : Number(r.value) })),
    redFlags,
    factYears,
    totalFacts: total.count ?? 0,
    changesPair,
    uncompared,
    riskChanges,
    comparisonCosts,
    intros,
    numbersUpdatedAt: updatedAt,
    numbersStale: updatedAt !== null && isStale(updatedAt, Date.now()),
    plan: loadPlan({ filings: filingRows, intros, textYears: text, uncompared: uncompared.length }, switches()),
  };
}

const switches = () => ({ text: textLoadConfig(process.env).enabled, intros: introConfig(process.env).enabled });

/** How many changes are stored for each pair. */
function storedChanges(client: SupabaseClient, companyId: number, pairs: readonly YearPair[]): Promise<number[]> {
  return Promise.all(
    pairs.map((p) =>
      client
        .from("risk_changes")
        .select("id", { count: "exact", head: true })
        .eq("company_id", companyId)
        .eq("from_year", p.from)
        .eq("to_year", p.to)
        .then((r) => {
          if (r.error) throw new Error(`Counting risk changes failed: ${r.error.message}`);
          return r.count ?? 0;
        }),
    ),
  );
}

/** Pairs never compared. A comparison that found no risks has a recorded run but no rows. */
function uncomparedPairs(pairs: readonly YearPair[], stored: readonly number[], runs: readonly { from_year: number; to_year: number }[]): YearPair[] {
  return pairs.filter((p, i) => stored[i] === 0 && !runs.some((c) => c.from_year === p.from && c.to_year === p.to));
}

/** What a company still needs before its page opens, without reading the page's data; null when it isn't loaded. */
export async function readLoadPlan(ticker: string): Promise<LoadPlan | null> {
  const client = db();
  const cik = (await findSecTicker(ticker))?.cik;
  // By CIK when the SEC lists the ticker, as loadReport does.
  const row = check(
    await client
      .from("companies")
      .select("id, filings(id, fiscal_year, form, status), company_intros(filing_id, status, sentences)")
      .eq(cik ? "cik" : "ticker", cik ?? ticker.toUpperCase())
      .maybeSingle(),
    "company",
  ) as unknown as { id: number; filings: IntroFiling[]; company_intros: IntroRow[] } | null;
  if (!row) return null;
  const text = selectableYears(row.filings.filter((f) => f.status === "embedded").map((f) => f.fiscal_year));
  const pairs = yearPairs(text);
  const [stored, runs] = await Promise.all([
    storedChanges(client, row.id, pairs),
    pairs.length > 0
      ? client
          .from("comparison_costs")
          .select("from_year, to_year")
          .eq("company_id", row.id)
          .then((r) => check(r, "comparisons") as unknown as { from_year: number; to_year: number }[])
      : Promise.resolve([]),
  ]);
  return loadPlan(
    { filings: row.filings, intros: row.company_intros, textYears: text, uncompared: uncomparedPairs(pairs, stored, runs).length },
    switches(),
  );
}

/** FactRow (database column names) → Fact (what the ratio engine's resolver reads). */
export function toFact(row: FactRow): Fact {
  return {
    concept: row.concept,
    unit: row.unit,
    periodStart: row.period_start,
    periodEnd: row.period_end,
    fiscalYear: row.fiscal_year,
    value: row.value,
  };
}
