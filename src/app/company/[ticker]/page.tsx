/**
 * Results page: /company/WMT. Lists everything the pipeline has stored for
 * one company (look: decisions 2026-12-27). Numbers and text pick their years apart
 * (decisions 2026-12-01): numbers show the latest 3 fiscal years, widened
 * or narrowed in place (?years=5); text covers the latest 2 downloaded
 * 10-Ks, with the next prior one addable (?textYears=3).
 * Below the company details, Numbers / Text tabs split the sections:
 * red flags, financials, ratios, filings and XBRL facts vs Ask the filings
 * and What changed (?tab=text; Numbers by default).
 */
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { AskPanel } from "@/components/ask-panel";
import { CompanyIntro } from "@/components/company-intro";
import { DownloadTenKs } from "@/components/download-10ks";
import { OpenFilingButton } from "@/components/filing-panel";
import { LoadCompany, RefreshNumbers } from "@/components/load-company";
import { NumbersYears } from "@/components/numbers-years";
import { NumbersTable } from "@/components/numbers-table";
import { PageHeader } from "@/components/page-header";
import { Section, SmallPrint } from "@/components/page-section";
import { RedFlags } from "@/components/red-flags";
import { ReportTabs } from "@/components/report-tabs";
import { RiskChanges } from "@/components/risk-changes";
import { readsText, reportName } from "@/lib/filings/forms";
import { itemNumber } from "@/lib/filings/items";
import { unreadableMessage, unreadableReason } from "@/lib/ingest/unreadable";
import { consecutivePairs } from "@/lib/risks/pipeline";
import { TextYears } from "@/components/text-years";
import { getProfile } from "@/metrics/profiles";
import { genericProfile } from "@/metrics/profiles/generic";
import { sectorCaveat } from "@/lib/ingest/sector";
import { reportingCurrency } from "@/metrics/currency";
import { standardNote, standardsByYear } from "@/metrics/standard";
import { formatDate, formatMoney, formatMonthDay } from "@/lib/web/format";
import { findSecTicker, loadReport, secTickerForCik, toFact, type ReportData } from "@/lib/web/queries";
import { buildInputTable, buildRatioTable, describeRedFlags, Footnotes, groupRedFlags, profileTags } from "@/lib/web/report";
import { parseTab, type ReportTab } from "@/lib/web/tabs";
import { describeYears, fiscalYearsLabel, initialNumberCount, nextPriorYear } from "@/lib/web/years";

export default function CompanyPage({ params, searchParams }: PageProps<"/company/[ticker]">) {
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-col gap-10 px-4 pt-4 pb-20">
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

/** A company the SEC lists but Filer hasn't loaded: its numbers load from here (decisions 2026-12-18). */
function NotLoaded({ company }: { company: { ticker: string; name: string; cik: string } }) {
  return (
    <>
      <PageHeader company={company} />
      <section className="flex flex-col gap-2">
        <h1 className="text-[32px] leading-[1.15] font-semibold tracking-tight">{company.name}</h1>
        <LoadCompany ticker={company.ticker} name={company.name} />
      </section>
    </>
  );
}

function CompanySection({ report }: { report: ReportData }) {
  const { company, filings } = report;
  return (
    <section className="flex max-w-3xl flex-col gap-3.5">
      <h1 className="text-[32px] leading-[1.15] font-semibold tracking-tight">{company.name}</h1>
      <CompanyIntro ticker={company.ticker} filings={filings} intros={report.intros} />
      <SmallPrint>
        {company.fiscal_year_end && <>Fiscal year ends {formatMonthDay(company.fiscal_year_end)}. </>}
        {report.numbersUpdatedAt && <>Numbers updated from the SEC {formatDate(report.numbersUpdatedAt)}.</>}
        {/* A week or older: check the SEC for newer numbers in the background (decisions 2026-12-19). */}
        {report.numbersStale && <RefreshNumbers ticker={company.ticker} />}
      </SmallPrint>
    </section>
  );
}

const th = "border-b border-black py-2 pr-4 text-left font-medium";
const td = "border-b border-gray-200 py-2 pr-4 align-top";

function YearSections({ report, initialTab, initialCount }: { report: ReportData; initialTab: ReportTab; initialCount: number }) {
  const years = report.numberYears;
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
  const flags = groupRedFlags(describeRedFlags(report.redFlags, profile));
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

      <RedFlags groups={flags} newestYear={latest!} rules={profile.redFlags.map((r) => r.label)} />

      <Section title="Key financials">
        <NumbersTable
          title="Key financials"
          years={years}
          notes={inputNotes}
          rows={inputs.map((row) => ({
            id: row.id,
            label: row.label,
            footnotes: row.footnotes,
            cells: row.cells.map((c) => ({
              text: c ? formatMoney(c.value, row.unit) : "—",
              value: c?.value ?? null,
              muted: !c,
              title: c?.tag,
              footnotes: [],
            })),
          }))}
        />
      </Section>

      <Section title="Ratios">
        <NumbersTable
          title="Ratios"
          years={years}
          notes={ratioNotes}
          rows={ratios.map((row) => ({
            id: row.id,
            label: row.label,
            about: row.description,
            footnotes: [],
            cells: row.cells.map((c) => ({ text: c.text, value: c.value, muted: c.value === null, footnotes: c.footnotes })),
          }))}
        />
        <SmallPrint>
          Figures come from the company&apos;s XBRL data at the SEC; point at one to see its tag. Ratios are calculated from them
          with Filer&apos;s {profile.label.toLowerCase()} formulas. A dash means not reported; n/a means the ratio can&apos;t be
          calculated. The grey line in each trend is zero.
        </SmallPrint>
      </Section>

      <Section title="Annual reports">
        <div className="overflow-x-auto">
          {/* Minimum width: on phones the table scrolls sideways instead of squeezing section titles into a sliver. */}
          <table className="w-full min-w-[44rem] border-collapse text-sm">
            <thead>
              <tr>
                <th className={th}>FY</th>
                <th className={th}>Filed</th>
                <th className={th}>Status</th>
                <th className={th}>Sections (pages · words)</th>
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
                  <td className={td}>{f.status === "failed" ? "Can't be searched" : f.status === "embedded" ? "Searchable" : "Saved, not searchable yet"}</td>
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
      >
        <details>
          <summary className="cursor-pointer">Show all</summary>
          <SmallPrint>Facts marked ✓ are used in the tables above.</SmallPrint>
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

      <Section title="Ask the filings">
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

      <Section title="What changed">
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
