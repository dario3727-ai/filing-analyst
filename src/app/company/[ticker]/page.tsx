/**
 * Results page: /company/WMT. Lists everything the pipeline has stored for
 * one company (look: decisions 2026-12-27). Numbers and text pick their years apart
 * (decisions 2026-12-01): numbers show the latest 3 fiscal years, widened
 * or narrowed in place (?years=5); text covers every downloaded report
 * (decisions 2026-12-27), shown as year tiles.
 * Below the company details, Numbers / Text tabs split the sections:
 * red flags, financials, ratios and XBRL facts vs the reports in use, Ask
 * the filings and the changes to the risk factors between two years
 * (?changes=2024; the newest two by default) (?tab=text; Numbers by default).
 */
import { LoadingLine } from "@/components/loading-book";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { AskPanel } from "@/components/ask-panel";
import { CompanyIntro } from "@/components/company-intro";
import { NumbersYears, PercentChangeSwitch, YearButtons } from "@/components/numbers-years";
import { NumbersTable } from "@/components/numbers-table";
import { PairPicker } from "@/components/pair-picker";
import { PageHeader } from "@/components/page-header";
import { Section, SmallPrint } from "@/components/page-section";
import { PrepareCompany } from "@/components/prepare-company";
import { RedFlags } from "@/components/red-flags";
import { RefreshNumbers } from "@/components/refresh-numbers";
import { ReportTabs } from "@/components/report-tabs";
import { ReportTiles } from "@/components/report-tiles";
import { RiskChanges } from "@/components/risk-changes";
import { readsText, reportName } from "@/lib/filings/forms";
import { unreadableMessage, unreadableReason } from "@/lib/ingest/unreadable";
import { getProfile } from "@/metrics/profiles";
import { genericProfile } from "@/metrics/profiles/generic";
import { sectorCaveat } from "@/lib/ingest/sector";
import { reportingCurrency } from "@/metrics/currency";
import { standardNote, standardsByYear } from "@/metrics/standard";
import { formatDate, formatMoney } from "@/lib/web/format";
import { featuredCompanies, WAITING_COUNT } from "@/lib/web/featured";
import { findSecTicker, listFeaturedCandidates, loadReport, secTickerForCik, toFact, type ReportData } from "@/lib/web/queries";
import { buildInputTable, buildRatioTable, describeRedFlags, Footnotes, groupRedFlags, labelsInSentence, profileTags, splitUnreported } from "@/lib/web/report";
import { reportTiles } from "@/lib/web/report-tiles";
import { changesTitle, yearPairs } from "@/lib/web/risk-pairs";
import { parseTab, type ReportTab } from "@/lib/web/tabs";
import { isReady } from "@/lib/prepare/plan";
import { fiscalYearsLabel, initialNumberCount } from "@/lib/web/years";

export default function CompanyPage({ params, searchParams }: PageProps<"/company/[ticker]">) {
  return (
    <main className="@container">
      <div className="page-column flex flex-col gap-10 pt-4 pb-20">
        <Suspense fallback={<LoadingLine className="text-sm text-gray-500">Loading…</LoadingLine>}>
          <Report params={params} searchParams={searchParams} />
        </Suspense>
      </div>
    </main>
  );
}

async function Report({ params, searchParams }: Pick<PageProps<"/company/[ticker]">, "params" | "searchParams">) {
  const { ticker } = await params;
  const query = await searchParams;
  const known = await findSecTicker(ticker);
  const report = await loadReport(ticker, known?.cik, query.changes);
  if (!report) {
    // Not loaded: a real SEC company loads from here; anything else is a 404.
    if (!known) notFound();
  } else if (!known) {
    // An old ticker of a company the SEC now lists under another: go there.
    const current = await secTickerForCik(report.company.cik);
    if (current) redirect(`/company/${current}`);
  }
  const company = report?.company ?? known!;
  const ready = report !== null && isReady(report.plan);
  // Something to look at while this one loads.
  const others = ready ? [] : featuredCompanies((await listFeaturedCandidates()).filter((c) => c.ticker !== company.ticker), WAITING_COUNT);

  return (
    <>
      <PageHeader company={{ ticker: company.ticker, name: company.name }} />
      {/* Opens when everything is ready (decisions 2026-12-27). The key: another company starts afresh. */}
      <PrepareCompany key={company.ticker} ticker={company.ticker} name={company.name} ready={ready} others={others}>
        {report && (
          <>
            <CompanySection report={report} />
            <YearSections report={report} initialTab={parseTab(query.tab)} initialCount={initialNumberCount(query.years, report.numberYears.length)} />
          </>
        )}
      </PrepareCompany>
    </>
  );
}

function CompanySection({ report }: { report: ReportData }) {
  const { company, filings } = report;
  return (
    <section className="flex text-column flex-col gap-3.5">
      <h1 className="text-[32px] leading-[1.15] font-semibold tracking-tight">{company.name}</h1>
      <CompanyIntro ticker={company.ticker} filings={filings} intros={report.intros} />
      {/* A week or older: check the SEC for newer numbers in the background (decisions 2026-12-19). */}
      {report.numbersStale && <RefreshNumbers ticker={company.ticker} />}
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
  // A figure missing in every year isn't a row of dashes: the "i" after the title names it.
  const { reported: inputs, unreported } = splitUnreported(buildInputTable(facts, profile, years, inputNotes, currency));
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

  const numbers =
    years.length === 0 ? (
      <p>
        Filer has no annual numbers for this company. Funds and ETFs (like SPY) file other reports, and some companies
        have no machine-readable figures at the SEC.
      </p>
    ) : (
    <NumbersYears total={years.length} initialCount={initialCount}>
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

      <Section
        title="Key financials"
        info={
          unreported.length > 0 &&
          `${report.company.name} didn’t report ${labelsInSentence(unreported)} in its SEC data for ${fiscalYearsLabel(years)}.`
        }
        beside={
          <>
            <PercentChangeSwitch />
            <YearButtons />
          </>
        }
      >
        <NumbersTable
          title="Key financials"
          years={years}
          notes={inputNotes}
          rows={inputs.map((row) => ({
            id: row.id,
            label: row.label,
            footnotes: row.footnotes,
            cells: row.cells.map((c, i) => {
              const change = row.changes[i] ?? null;
              return {
                text: c ? formatMoney(c.value, row.unit) : "—",
                value: c?.value ?? null,
                muted: !c,
                title: c?.tag,
                footnotes: [],
                change: change && {
                  fraction: change.fraction,
                  title: `From ${formatMoney(change.from, row.unit)} to ${formatMoney(change.to, row.unit)}${change.split ? `, adjusted for a ${change.split} stock split` : ""}`,
                },
              };
            }),
          }))}
        />
      </Section>

      {/* Banks and insurers have no rules yet: "No red flags" would claim a check that never ran. */}
      {profile.redFlags.length > 0 && <RedFlags groups={flags} newestYear={latest!} rules={profile.redFlags.map((r) => r.label)} />}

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

  // Text is read from 10-Ks and 20-Fs; a 40-F's is in attached documents Filer doesn't read yet (decisions 2026-12-21).
  const withText = report.filings.filter((f) => readsText(f.form));
  const otherForm = report.filings.find((f) => !readsText(f.form))?.form;
  const name = reportName(withText.map((f) => f.form));
  const shownName = reportName(withText.filter((f) => textYears.includes(f.fiscal_year)).map((f) => f.form));
  // Tried, but the text can't be searched: the tile says so, and why is said here.
  const unreadable = withText.filter((f) => f.status === "failed");
  const formByYear = Object.fromEntries(report.filings.map((f) => [f.fiscal_year, f.form]));
  const pairs = yearPairs(textYears);
  // Null with a single report in use: there is nothing to compare yet, so no such section.
  const changes = report.changesPair && changesTitle([report.changesPair.from, report.changesPair.to].map((y) => formByYear[y] ?? "10-K"));
  const tiles = reportTiles(withText, textYears);
  const reports = (
    <Section title={`${name}s Filer reads`}>
      {textYears.length === 0 ? (
        <p className="text-gray-700">None yet. Add {name}s to ask questions about them and see what changed from year to year.</p>
      ) : (
        // Only while there is a year left to add.
        tiles.some((t) => t.state === "available") && (
          <p className="text-gray-700">
            <strong className="font-semibold">Ask the filings</strong>
            {changes ? (
              <>
                {" "}
                and <strong className="font-semibold">{changes}</strong> only reference
              </>
            ) : (
              " only references"
            )}{" "}
            files marked “in use.” Download an older file to query a specific year.
          </p>
        )
      )}
      <ReportTiles ticker={report.company.ticker} report={name} tiles={tiles} />
      {unreadable.map((f) => (
        <SmallPrint key={f.id}>{unreadableMessage([f.fiscal_year], f.form, unreadableReason(f))}</SmallPrint>
      ))}
    </Section>
  );
  const text =
    withText.length === 0 ? (
      <p>
        {otherForm
          ? `${report.company.name} files its annual report on Form ${otherForm}. Filer reads the numbers in those, but not the text yet (it is in separate attached documents), so Ask the filings and the risk factor changes aren't available for this company.`
          : `The SEC lists no annual report for ${report.company.name} in the last 10 years, so there is no text to search.`}
      </p>
    ) : textYears.length === 0 ? (
      reports
    ) : (
    <>
      {reports}

      <Section
        title="Ask the filings"
        info="Ask a question in your own words, such as why margins fell. AI writes the answer from the reports marked “In use” above. Click the book after a sentence to see the passage it came from."
      >
        <AskPanel
          // A new set of years starts a fresh Ask: an answer belongs to the years it searched.
          key={fiscalYearsLabel(textYears)}
          ticker={report.company.ticker}
          companyName={report.company.name}
          report={shownName}
          fromYear={textYears[0]!}
          toYear={textYears.at(-1)!}
        />
      </Section>

      {report.changesPair && changes && (
        <Section
          title={changes}
          info="Companies have to list what could hurt their business. This compares that list from one year’s report to the next: green risks are new, red ones were removed and blue ones were reworded. In each group, the ones that matter most come first."
        >
          {pairs.length > 1 && <PairPicker pairs={pairs} chosen={report.changesPair} />}
          <RiskChanges
            pair={report.changesPair}
            rows={report.riskChanges}
            uncompared={report.uncompared}
            filings={{
              ticker: report.company.ticker,
              idByYear: Object.fromEntries(downloaded.map((f) => [f.fiscal_year, Number(f.id)])),
              formByYear,
            }}
          />
        </Section>
      )}
    </>
  );

  return <ReportTabs initialTab={initialTab} numbers={numbers} text={text} />;
}
