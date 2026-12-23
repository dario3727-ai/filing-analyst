/**
 * Results page: /company/WMT. Lists everything the pipeline has stored for
 * one company, unstyled, with each section labeled by the milestone that
 * produces it (milestone 2.5). Numbers and text pick their years apart
 * (decisions 2026-12-01): numbers show the latest 3 fiscal years, widened
 * or narrowed in place (?years=5); text covers the latest 2 downloaded
 * 10-Ks, with the next prior one addable (?textYears=3).
 * Below the company details, Numbers / Text tabs split the sections:
 * financials, ratios, red flags, filings and XBRL facts vs Ask the filings
 * and What changed (?tab=text; Numbers by default).
 */
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { AskPanel } from "@/components/ask-panel";
import { CompanyIntro } from "@/components/company-intro";
import { DownloadTenKs } from "@/components/download-10ks";
import { OpenFilingButton } from "@/components/filing-panel";
import { LoadCompany, RefreshNumbers } from "@/components/load-company";
import { NoneShown, NumbersYears, ShownForAge, YearCell } from "@/components/numbers-years";
import { ReportTabs } from "@/components/report-tabs";
import { RiskChanges } from "@/components/risk-changes";
import { readsText, reportName } from "@/lib/filings/forms";
import { itemNumber } from "@/lib/filings/items";
import { unreadableMessage, unreadableReason } from "@/lib/ingest/unreadable";
import { consecutivePairs } from "@/lib/risks/pipeline";
import { SearchForm } from "@/components/search-form";
import { TextYears } from "@/components/text-years";
import { getProfile } from "@/metrics/profiles";
import { genericProfile } from "@/metrics/profiles/generic";
import { sectorCaveat } from "@/lib/ingest/sector";
import { reportingCurrency } from "@/metrics/currency";
import { standardNote, standardsByYear } from "@/metrics/standard";
import { formatDate, formatMoney, formatMonthDay } from "@/lib/web/format";
import { findSecTicker, loadReport, secTickerForCik, toFact, type ReportData } from "@/lib/web/queries";
import { buildInputTable, buildRatioTable, describeRedFlags, Footnotes, profileTags } from "@/lib/web/report";
import { parseTab, type ReportTab } from "@/lib/web/tabs";
import { describeYears, fiscalYearsLabel, initialNumberCount, nextPriorYear } from "@/lib/web/years";

export default function CompanyPage({ params, searchParams }: PageProps<"/company/[ticker]">) {
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-col gap-10 px-4 py-8">
      <Suspense fallback={<p className="text-sm text-gray-500">Loading…</p>}>
        <Report params={params} searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Report({ params, searchParams }: Pick<PageProps<"/company/[ticker]">, "params" | "searchParams">) {
  const { ticker } = await params;
  const query = await searchParams;
  const known = await findSecTicker(ticker);
  const report = await loadReport(ticker, query.textYears, known?.cik);
  if (!report) {
    // Not loaded: a real SEC company gets a page saying so; anything else is a 404.
    if (!known) notFound();
    return <NotLoaded company={known} />;
  }
  if (!known) {
    // An old ticker of a company the SEC now lists under another: go there.
    const current = await secTickerForCik(report.company.cik);
    if (current) redirect(`/company/${current}`);
  }

  return (
    <>
      <PageHeader company={{ ticker: report.company.ticker, name: report.company.name }} />
      <CompanySection report={report} />
      <YearSections report={report} initialTab={parseTab(query.tab)} initialCount={initialNumberCount(query.years, report.numberYears.length)} />
    </>
  );
}

function PageHeader({ company }: { company: { ticker: string; name: string } }) {
  return (
    <header className="flex flex-col gap-4">
      <Link href="/" className="text-2xl font-semibold">
        Filer
      </Link>
      <SearchForm key={company.ticker} initial={company} />
    </header>
  );
}

/** A company the SEC lists but Filer hasn't loaded: its numbers load from here (decisions 2026-12-18). */
function NotLoaded({ company }: { company: { ticker: string; name: string; cik: string } }) {
  return (
    <>
      <PageHeader company={company} />
      <section className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold">
          {company.name} <span className="font-mono text-gray-500">({company.ticker})</span>
        </h1>
        <p className="text-sm text-gray-500">CIK {company.cik}</p>
        <LoadCompany ticker={company.ticker} name={company.name} />
      </section>
    </>
  );
}

function Section({ title, source, children }: { title: string; source: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <div>
        <h2 className="text-lg font-semibold">{title}</h2>
        <p className="text-xs text-gray-500">{source}</p>
      </div>
      {children}
    </section>
  );
}

const th = "border border-gray-300 px-2 py-1 text-left font-medium";
const td = "border border-gray-300 px-2 py-1 align-top";
// The label column stays put while a wide (up to 10-year) table scrolls sideways.
const sticky = "sticky left-0 z-[1] bg-white";

function Sup({ notes }: { notes: number[] }) {
  return notes.length > 0 ? <sup className="text-gray-500">{notes.join(",")}</sup> : null;
}

function NoteList({ notes }: { notes: Footnotes }) {
  const list = notes.list();
  if (list.length === 0) return null;
  return (
    <ol className="list-none text-xs text-gray-600">
      {list.map((n) => (
        <li key={n.n}>
          <sup>{n.n}</sup> {n.text}
        </li>
      ))}
    </ol>
  );
}

function CompanySection({ report }: { report: ReportData }) {
  const { company, filings, selectable, factYears } = report;
  const notSearchable = filings.filter((f) => f.status === "failed").map((f) => f.fiscal_year);
  const notDownloaded = filings.filter((f) => f.status !== "embedded" && f.status !== "failed").map((f) => f.fiscal_year);
  const forms = [...new Set(filings.map((f) => f.form))].join(", ") || "none listed";
  return (
    <Section title={`${company.name} (${company.ticker})`} source="Milestone 1 · SEC submissions API → companies, filings">
      <CompanyIntro ticker={company.ticker} filings={filings} intros={report.intros} />
      <ul className="text-sm">
        <li>CIK {company.cik} · SIC {company.sic_code ?? "unknown"} · sector profile: {company.sector_profile}</li>
        <li>Fiscal year ends: {company.fiscal_year_end ? formatMonthDay(company.fiscal_year_end) : "unknown"}</li>
        <li>
          Annual reports ({forms}) with searchable text: {describeYears(selectable) || "none"}
          {notDownloaded.length > 0 && <> · text not downloaded: {describeYears(notDownloaded)}</>}
          {notSearchable.length > 0 && <> · text not searchable: {describeYears(notSearchable)}</>}
        </li>
        <li>
          XBRL facts stored: {report.totalFacts.toLocaleString("en-US")}
          {factYears && (
            <>
              {" "}
              (fiscal {factYears.first}–{factYears.last})
            </>
          )}
        </li>
        {report.numbersUpdatedAt && (
          <li>
            Numbers last updated from the SEC: {formatDate(report.numbersUpdatedAt)}
            {/* A week or older: check the SEC for newer numbers in the background (decisions 2026-12-19). */}
            {report.numbersStale && <RefreshNumbers ticker={company.ticker} />}
          </li>
        )}
      </ul>
    </Section>
  );
}

function YearSections({ report, initialTab, initialCount }: { report: ReportData; initialTab: ReportTab; initialCount: number }) {
  const years = report.numberYears;
  // A year's age: how many years before the newest one it is (0 = newest). Columns hide by age.
  const ageOf = (year: number) => years.at(-1)! - year;
  const own = getProfile(report.company.sector_profile);
  const profile = own ?? genericProfile;
  const caveat = sectorCaveat(report.company.sic_code);
  const facts = report.facts.map(toFact);
  const currency = reportingCurrency(facts);

  const accounting = standardNote(report.company.name, standardsByYear(facts, profile.inputs, currency), years);
  // Filings are newest first; the SEC's data can lag a report it has already published.
  const newestReport = report.filings[0];

  const inputNotes = new Footnotes();
  const inputs = buildInputTable(facts, profile, years, inputNotes, currency);
  const ratioNotes = new Footnotes();
  const ratios = buildRatioTable(report.ratios, profile, years, ratioNotes);
  const flags = describeRedFlags(report.redFlags, profile);
  const used = profileTags(profile);
  const latest = years.at(-1);
  const latestFacts = report.facts
    .filter((f) => f.fiscal_year === latest)
    .sort((a, b) => a.concept.localeCompare(b.concept) || a.period_end.localeCompare(b.period_end));
  const downloaded = report.filings.filter((f) => f.storage_path !== null);
  const textYears = report.textYears;
  const passages = downloaded.filter((f) => textYears.includes(f.fiscal_year)).reduce((sum, f) => sum + (f.passages ?? 0), 0);

  const numbers =
    years.length === 0 ? (
      <p>
        Filer has no annual numbers for this company. Funds and ETFs (like SPY) file other reports, and some companies
        have no machine-readable figures at the SEC.
      </p>
    ) : (
    <NumbersYears years={years} initialCount={initialCount}>
      {!own && (
        <p className="text-sm">
          No sector profile for &quot;{report.company.sector_profile}&quot;: generic metrics are applied.
        </p>
      )}
      {caveat && <p className="text-sm text-gray-700">{caveat}</p>}
      {currency !== "USD" && (
        <p className="text-sm text-gray-700">
          {report.company.name} reports in {currency}, so amounts are shown in {currency}, not converted to US dollars.
          Ratios don&apos;t depend on the currency.
        </p>
      )}
      {accounting && <p className="text-sm text-gray-700">{accounting}</p>}
      {newestReport && latest !== undefined && newestReport.fiscal_year > latest && (
        <p className="text-sm text-gray-700">
          The FY{newestReport.fiscal_year} {newestReport.form} was filed on {formatDate(newestReport.filed_at)}, but its figures
          aren&apos;t in the SEC&apos;s data yet, so the newest year here is FY{latest}.
        </p>
      )}
      {years.length === 1 && (
        <p className="text-sm text-gray-700">
          Only one fiscal year of numbers is available, so growth and year-over-year red flags can&apos;t be computed yet.
        </p>
      )}

      <Section title="Key financials" source="Milestone 1 · XBRL company facts → financial_facts (hover a value to see its XBRL tag; — means not reported)">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr>
                <th className={`${th} ${sticky}`}>Input</th>
                {years.map((y) => (
                  <YearCell key={y} age={ageOf(y)} header className={th}>
                    FY{y}
                  </YearCell>
                ))}
              </tr>
            </thead>
            <tbody>
              {inputs.map((row) => (
                <tr key={row.id}>
                  <td className={`${td} ${sticky}`}>
                    {row.label}
                    <Sup notes={row.footnotes} />
                  </td>
                  {row.cells.map((c, i) => (
                    <YearCell key={years[i]} age={ageOf(years[i]!)} className={`${td} text-right tabular-nums`} title={c?.tag}>
                      {c ? formatMoney(c.value, row.unit) : "—"}
                    </YearCell>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <NoteList notes={inputNotes} />
      </Section>

      <Section title="Ratios" source={`Milestone 1 · ratio engine (${profile.label} profile) → ratios`}>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr>
                <th className={`${th} ${sticky}`}>Metric</th>
                {years.map((y) => (
                  <YearCell key={y} age={ageOf(y)} header className={th}>
                    FY{y}
                  </YearCell>
                ))}
              </tr>
            </thead>
            <tbody>
              {ratios.map((row) => (
                <tr key={row.id}>
                  <td className={`${td} ${sticky} min-w-[12rem]`}>
                    {row.label}
                    <div className="text-xs text-gray-500">{row.description}</div>
                  </td>
                  {row.cells.map((c, i) => (
                    <YearCell key={years[i]} age={ageOf(years[i]!)} className={`${td} text-right tabular-nums ${c.notApplicable ? "text-gray-500" : ""}`}>
                      {c.text}
                      <Sup notes={c.footnotes} />
                    </YearCell>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <NoteList notes={ratioNotes} />
      </Section>

      <Section title="Red flags" source="Milestone 1 · rules in the sector profile → red_flags">
        <NoneShown ages={flags.map((f) => ageOf(f.fiscalYear))}>
          <p className="text-sm">No red flags fired in the years shown.</p>
        </NoneShown>
        <ul className="flex flex-col gap-2 text-sm empty:hidden">
          {flags.map((f) => (
            <ShownForAge key={`${f.fiscalYear}-${f.rule}`} age={ageOf(f.fiscalYear)}>
              <li>
                <strong>
                  FY{f.fiscalYear}: {f.label}
                </strong>{" "}
                · {f.detail}
                <div className="text-xs text-gray-500">Rule: {f.threshold}</div>
              </li>
            </ShownForAge>
          ))}
        </ul>
        <p className="text-xs text-gray-500">
          Rules checked: {profile.redFlags.map((r) => r.label).join("; ")}.
        </p>
      </Section>

      <Section title="Annual reports and sections" source="Milestone 2 · documents in Storage → parser → sections, chunks">
        <div className="overflow-x-auto">
          {/* Minimum width: on phones the table scrolls sideways instead of squeezing section titles into a sliver. */}
          <table className="w-full min-w-[44rem] border-collapse text-sm">
            <thead>
              <tr>
                <th className={th}>FY</th>
                <th className={th}>Filed</th>
                <th className={th}>Status</th>
                <th className={th}>Sections found (pages · words)</th>
                <th className={th}>Passages</th>
              </tr>
            </thead>
            <tbody>
              {downloaded.map((f) => (
                <tr key={f.id}>
                  <td className={td}>
                    {/* Opens this 10-K in the side panel (decisions 2026-12-02). */}
                    <OpenFilingButton filingId={Number(f.id)} ticker={report.company.ticker}>
                      FY{f.fiscal_year} {f.form}
                    </OpenFilingButton>
                    <div className="text-xs text-gray-500">period ends {f.period_end}</div>
                  </td>
                  <td className={td}>{f.filed_at}</td>
                  <td className={td}>{f.status === "failed" ? "not searchable" : f.status}</td>
                  <td className={td}>
                    {f.sections.length === 0 ? (
                      "none"
                    ) : (
                      <ul>
                        {[...f.sections]
                          .sort((a, b) => a.page_start - b.page_start)
                          .map((s) => (
                            <li key={s.item}>
                              Item {itemNumber(s.item, f.form)}: {s.title} ({s.page_end > 1 && `p. ${s.page_start}–${s.page_end} · `}{s.word_count.toLocaleString("en-US")})
                            </li>
                          ))}
                      </ul>
                    )}
                  </td>
                  <td className={`${td} text-right tabular-nums`}>{f.passages ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      <Section
        title={`All XBRL facts for FY${latest} (${latestFacts.length})`}
        source="Milestone 1 · financial_facts. Facts marked ✓ are read by the profile; the rest are candidates for new metrics."
      >
        <details>
          <summary className="cursor-pointer text-sm">Show all</summary>
          <div className="overflow-x-auto">
            <table className="mt-2 w-full min-w-[36rem] border-collapse text-xs">
              <thead>
                <tr>
                  <th className={th}>Used</th>
                  <th className={th}>Concept</th>
                  <th className={th}>Value</th>
                  <th className={th}>Period</th>
                </tr>
              </thead>
              <tbody>
                {latestFacts.map((f) => (
                  <tr key={`${f.concept}-${f.unit}-${f.period_start}-${f.period_end}`}>
                    <td className={td}>{used.has(f.concept) ? "✓" : ""}</td>
                    <td className={`${td} font-mono`}>{f.concept}</td>
                    <td className={`${td} text-right tabular-nums`}>{formatMoney(f.value, f.unit)}</td>
                    <td className={td}>{f.period_start ? `${f.period_start} → ${f.period_end}` : `at ${f.period_end}`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      </Section>
    </NumbersYears>
    );

  // Years ready to search; the rest (including a download that stopped halfway) can still be downloaded.
  const ready = report.filings.filter((f) => f.status === "embedded").map((f) => f.fiscal_year);
  // Text is read from 10-Ks and 20-Fs; a 40-F's is in attached documents Filer doesn't read yet (decisions 2026-12-21).
  const withText = report.filings.filter((f) => readsText(f.form));
  const otherForm = report.filings.find((f) => !readsText(f.form))?.form;
  // Tried, but the text can't be searched: said once, and not offered again.
  const unreadable = withText.filter((f) => f.status === "failed");
  const offered = withText.filter((f) => f.status !== "failed").map((f) => f.fiscal_year);
  const name = reportName(withText.map((f) => f.form));
  const shownName = reportName(withText.filter((f) => textYears.includes(f.fiscal_year)).map((f) => f.form));
  const unreadableNotes = unreadable.map((f) => (
    <p key={f.id} className="text-sm text-gray-600">
      {unreadableMessage([f.fiscal_year], f.form, unreadableReason(f))}
    </p>
  ));
  const moreYears = offered.filter((y) => !ready.includes(y)).sort((a, b) => a - b);
  const text =
    textYears.length === 0 && withText.length === 0 && otherForm ? (
      <p>
        {report.company.name} files its annual report on Form {otherForm}. Filer reads the numbers in those, but not the text yet (it
        is in separate attached documents), so Ask the filings and What changed aren&apos;t available for this company.
      </p>
    ) : textYears.length === 0 ? (
      <>
        {unreadableNotes}
        {(offered.length > 0 || unreadable.length === 0) && (
          <DownloadTenKs
            ticker={report.company.ticker}
            companyName={report.company.name}
            report={name}
            // Every report listed for the company (the numbers load lists the last 10 years).
            available={offered}
          />
        )}
      </>
    ) : (
    <>
      {unreadableNotes}
      <TextYears years={textYears} addable={nextPriorYear(report.selectable, textYears)} />
      {moreYears.length > 0 && (
        <details className="text-sm">
          <summary className="cursor-pointer text-gray-700 underline">Download more {name}s ({describeYears(moreYears)} available)</summary>
          <div className="mt-3">
            <DownloadTenKs
              ticker={report.company.ticker}
              companyName={report.company.name}
              report={name}
              available={offered}
              downloaded={ready}
            />
          </div>
        </details>
      )}

      <Section title="Ask the filings" source="Milestone 3 · POST /api/ask: hybrid search → Claude with citations → number check against XBRL">
        <AskPanel
          // A new set of years starts a fresh Ask: an answer belongs to the years it searched.
          key={fiscalYearsLabel(textYears)}
          ticker={report.company.ticker}
          companyName={report.company.name}
          report={shownName}
          fromYear={textYears[0]!}
          toYear={textYears.at(-1)!}
          passageCount={passages}
        />
      </Section>

      <Section
        title="What changed"
        source="Milestone 5 · Risk Factors compared year over year: code finds the changes → risk_changes; Claude Haiku summarizes and rates them"
      >
        <RiskChanges
          rows={report.riskChanges}
          costs={report.comparisonCosts}
          missing={consecutivePairs(textYears).filter(
            ([from, to]) =>
              !report.riskChanges.some((r) => r.from_year === from && r.to_year === to) &&
              !report.comparisonCosts.some((c) => c.from_year === from && c.to_year === to),
          )}
          filings={{
            ticker: report.company.ticker,
            idByYear: Object.fromEntries(report.filings.filter((f) => f.storage_path !== null).map((f) => [f.fiscal_year, Number(f.id)])),
            formByYear: Object.fromEntries(report.filings.map((f) => [f.fiscal_year, f.form])),
          }}
        />
      </Section>
    </>
  );

  return <ReportTabs initialTab={initialTab} numbers={numbers} text={text} />;
}
