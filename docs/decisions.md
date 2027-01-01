# Decision log

Each entry: date, decision, why, alternatives considered. Useful for interviews: "why did you build it this way?"

## 2026-11-23: Build an SEC filing analyst as the portfolio project
- **Why:** real, free public data; builds AI engineering skills employers ask for (retrieval, citations, extraction, evals); closes my gap in reading financial statements.
- **Alternatives:** portfolio risk dashboard (easier, but AI would be a thin layer); cash-flow tool on Off the Wall data (no real data yet).

## 2026-11-23: Value comes from the text, not the ratios
- **Why:** ratios and EPS are free elsewhere. The product is cited answers about *why*, and detecting changes between filings. Ratios check the AI, trigger red flags and feed evals.

## 2026-11-23: Retail only for version one
- **Why:** consistent metrics across companies, meaningful red flags, faster to a working demo, manageable evals.
- **Guardrails:** sector profiles from day one; missing data → "not applicable"; 5–6 retailers for parsing variety; one non-retail company as a crash test.
- **Alternatives:** mixed sectors from the start (more general, slower); 3 retailers (too little variety).

## 2026-11-23: Next.js on Vercel for the frontend and API routes
- **Why:** one project for UI and server endpoints; free Hobby hosting for a personal project.
- **Alternatives:** Vite + React with Supabase Edge Functions.

## 2026-11-23: Ingestion runs as a Node script, not a serverless function
- **Why:** large downloads and embedding can exceed serverless time limits.

## 2026-11-23: Numbers from XBRL; Claude for text only
- **Why:** accuracy. The AI never produces a financial figure; code reads it from tagged data.

## 2026-11-23: Voyage for embeddings, pgvector in Supabase for search
- **Why:** Anthropic doesn't offer an embedding model; Voyage's free tier covers v1; pgvector avoids a separate vector database.

## 2026-11-23: Public repo from day one; Claude Code teaches as it builds
- **Why:** employers can see progress and commit history; I need to understand and explain every part.

## 2026-11-23: Tailwind CSS for styling
- **Why:** the default with Next.js; quick to build the mockup's three screens in milestone 4; free.
- **Alternatives:** plain CSS / CSS Modules (nothing extra to learn, but slower to build the UI).

## 2026-11-23: Develop inside WSL (Linux), not directly on Windows
- **Why:** Windows Smart App Control blocks an unsigned compiled file that Vitest needs (Rolldown's native binding), so tests couldn't run on Windows. WSL runs the same OS as GitHub Actions and Vercel, so local results match CI, and Smart App Control stays on.
- **Alternatives:** a local WebAssembly patch (works, but must be re-applied after every `npm install` and can't go in `package.json` because it breaks clean installs); turning off Smart App Control (lowers the PC's protection).

## 2026-11-23: Supabase CLI for migrations; pgvector and the storage bucket are migrations too
- **Why:** `npm run db:migrate` (`supabase db push --remote`) applies only migrations that haven't run and records them in the database, so the schema is reproducible and never edited by hand. Creating the `raw-filings` bucket and enabling pgvector in SQL keeps the whole setup in Git.
- **Details:** bucket is private with no access policies (service-role key only), 50 MB per file (free-plan maximum), HTML only. pgvector lives in the `extensions` schema, as Supabase recommends. Project region East US, close to Vercel's default region.
- **Note:** Supabase CLI 3.x targets a local Docker database by default; commands for the real project need `--remote`.
- **Alternatives:** pasting SQL into the dashboard editor (no dependency, but nothing tracks what ran).

## 2026-11-24: Test set: Walmart, Target, Costco, Kroger, Gap, Five Below; Adobe as crash test
- **Why:** six retailers of different formats and sizes, checked against SEC submissions and XBRL data (each filed an inline-XBRL 10-K in every one of the last 3–4 years checked). Each adds a different case for the parser and the tag fallbacks:
  - **Walmart:** fixed Jan 31 year end (no 53-week years); COGS tagged `CostOfRevenue`.
  - **Target:** 52/53-week year (FY ending 2024-02-03 had 53 weeks); COGS tagged `CostOfGoodsAndServicesSold`.
  - **Costco:** August year end; stopped using the `Revenues` tag after FY2025, so revenue needs a fallback.
  - **Kroger:** none of the standard COGS tags in recent 10-Ks and `InventoryNet` only outside 10-Ks; likely company-specific tags. The hardest case; gross margin may honestly be "not applicable."
  - **Gap:** no `InventoryNet` tag; document names changed from `gps-` to `gap-` after the 2024 ticker change.
  - **Five Below:** smaller company with standard tags: the clean baseline.
- **Crash test:** Adobe. Software, no inventory or standard COGS tags, so inventory ratios must come out "not applicable"; November/December year end with a 53-week FY2023.
- **Found along the way:** companies label fiscal years differently (Walmart calls the year ending Jan 2026 "fiscal 2026," Target "fiscal 2025"). One labeling rule is needed; decide it in the company facts task.
- **Alternatives:** Microsoft as crash test (rejected: reports inventory and COGS, so retail ratios would calculate); Salesforce (works, but its January year end adds nothing the retailers don't cover).

## 2026-11-24: Configurable fiscal-year window instead of "last 3 years"
- **Decision:** `npm run ingest -- --ticker <T> --from <YEAR> --to <YEAR>` loads 10-K text for that window; all XBRL annual facts are stored for every available year regardless; the frontend gets a year-range picker limited to loaded years. Short window while developing (2 years minimum, so growth rates, red flags and What changed can be tested); longer for the demo.
- **Why:** lets users compare any span (e.g. 2020–2023) within what's loaded. XBRL is one request per company whatever the span, so storing every year costs almost nothing. Text (download, parsing, embeddings, Claude comparisons) grows per year, so the window controls it.
- **Fits the free tier (measured 2026-11-24 for the 7 test-set companies):**
  - XBRL, all years (2009–2026): ~32,000 unique annual facts in total → roughly 13 MB of the 500 MB database.
  - Raw 10-K HTML: 1.4–4.8 MB each (Kroger largest), average 2.3 MB → ~115 MB of 1 GB storage for 7 years of all 7 companies.
  - Chunks + embeddings (estimate, to be measured in milestones 2–3): ~3–4 MB per 10-K → ~75 MB for 3 years, ~180 MB for 7 years. Total database for a 7-year window ≈ 200 MB.
  - If space gets tight: store embeddings as `halfvec` (half the size), or skip Item 8 tables (already planned).
- **Alternatives:** fixed last 3 years (simpler, but no user choice); loading years on demand (out of scope for v1).

## 2026-11-24: Fiscal year = the calendar year most of its months fall in
- **Decision:** a fiscal year ending 2026-01-31 is labeled 2025; one ending 2026-08-30 is 2026; one ending 2025-11-28 is 2025. Derived from period dates; the UI also shows "FY ending Jan 31, 2026."
- **Why:** matches 6 of the 7 test-set companies' own labels (all but Walmart) and the SEC's calendar-year "frames," and gives the same period the same label across companies, so a year range compares like with like.
- **Verified:** the SEC's `fy` field can't be used. Walmart's 10-K filed 2026-03-13 reports revenue for periods ending Jan 2024, 2025 and 2026, all with `fy=2026`; the period ending 2024-01-31 appears in three filings (`fy` 2024, 2025, 2026).
- **Alternatives:** the year the period ends (matches Walmart only, and mislabels a year ending in early January).

## 2026-11-24: Keep the latest reported value when filings repeat a number
- **Decision:** `financial_facts` holds one row per company, concept, unit and period; when several 10-Ks report it, the most recently filed value wins, with its accession number and filing date.
- **Why:** later 10-Ks restate (correct) earlier numbers; using the latest puts every year on the same basis, as a 10-K's own comparison tables do.
- **Alternatives:** as originally reported (shows what investors saw at the time, but restated years can be on different bases).

## 2026-11-24: Row-level security on every table; public data is read-only for the browser key
- **Decision:** RLS on all tables. `companies`, `filings`, `financial_facts`, `ratios`, `red_flags` get a SELECT-only policy and grant for `anon`/`authenticated`; `ingestion_runs` gets none. Only the secret key (server and scripts) writes.
- **Why:** Supabase exposes tables over a REST API to anyone holding the publishable key, which ships to the browser. The data is public SEC data, so reading is fine; writing must never be. Verified over REST: reads return 200; insert, delete and reading `ingestion_runs` return "permission denied."
- **Alternatives:** no public access, with every read going through Next.js server routes (tighter, more code for public data).

## 2026-11-24: supabase-js behind a small store interface
- **Decision:** `@supabase/supabase-js` for database access. Ingest code talks to an `IngestStore` interface (start/update run, upsert company, upsert filings); `supabase-store.ts` implements it with the secret key, and tests use an in-memory fake.
- **Why:** official client, same REST API and RLS we tested, reused by the frontend later. The interface keeps pipeline logic testable without a database, like the fake clock and fake fetch.
- **Details:** upserts key on `cik` and `accession_no`, and never send `status` or `storage_path`, so re-running submissions can't undo later steps. Each run is logged in `ingestion_runs`, failed runs included.
- **Alternatives:** hand-written fetch calls to the REST API (no dependency, but rebuilding what the client does).

## 2026-11-24: Which company facts are stored, and de-duplication verified on real data
- **Kept:** facts from 10-K and 10-K/A; durations of 350–380 days (52/53-week years); point-in-time values only at a fiscal year end (dates taken from the annual durations). Dropped: 10-Q facts, quarterly values inside 10-Ks, cover-page dates such as shares outstanding in March.
- **De-duplication (real data, all 7 companies, every year since ~2007):** about half of annual 10-K facts are repeats. Walmart: 8,514 annual facts reported → 4,085 unique; 2,850 periods reported more than once. Totals: 28,252 unique facts stored, 10 MB. Re-running a company leaves the row count unchanged, and the database has 0 duplicate periods.
- **Restatements:** 47–387 periods per company were later reported with a different value: stock splits (Kroger fiscal 2013 diluted EPS $2.90 → $1.45), reclassifications (Target fiscal 2013 cost of goods sold −2.2%, Gap receivables −10.6%) and rounding (Adobe, ≤0.02%). The latest value is kept, per the decision above.

## 2026-11-24: Ratio engine rules: splits, 53-week years, crash test
- **Stock splits (resolves the open issue below):** a split is detected when diluted shares change by at least ×1.4 (or ÷1.4) and land within 6% of a clean factor (1.5, 2, 3, 4, 5, 10, 20 or the reverse), with total assets moving less than ×1.5 (otherwise it may be a merger). The prior year's per-share value is divided by the factor, with a note; an unclear jump makes per-share comparisons "not applicable." Result on real data: Walmart fiscal 2021 EPS growth +2.3% (×2.96 → 3-for-1), Kroger fiscal 2013 +4.7% (×1.94 → 2-for-1), instead of −66% and −48%.
- **53-week years:** values as reported, with a note only where the extra week distorts the metric: growth (a 53-week year compared with a 52-week one) and metrics setting a year's flow against balances (turnover, days, return on assets). Margins compare same-year flows, so they get no note.
- **Crash test:** companies without their own profile get the retail profile, labeled "Retail metrics applied to a non-retail company (crash test)" on every result. Adobe: 228 results, all labeled; inventory metrics not applicable.
- **Storage:** every metric for every fiscal year with any data (about 228 rows per company), with the values, tags and notes used in `ratios.inputs`.
- **Older-year fallbacks:** added `SalesRevenueGoodsNet` (Kroger before 2016) and `CostOfMerchandiseSalesBuyingAndOccupancyCosts` (Gap 2010–2016), each equal to the newer tag in an overlap year. Not added: pre-tax income as a stand-in for Target's missing operating-income years (a different number).
- **Spot check (Target fiscal 2024):** all 11 computed ratios match an independent SQL calculation from the raw facts, and the raw inputs (net sales $106,566M, cost of sales $76,502M, operating income $5,566M, net earnings $4,091M, inventory $12,740M / $11,886M, diluted EPS $8.86 / $8.94) were checked by hand against the 10-K (tgt-20250201.htm) on 2026-11-24 and match.
- **Alternatives:** always "not applicable" across splits; scaling 53-week years to 52 weeks (over-corrects, since the extra week is usually slow); all "not applicable" for the crash test.

## 2026-11-24: Retail red-flag rules and thresholds
Calibrated on the six retailers, fiscal 2015–2025 (66 company-years); about a quarter of company-years get at least one flag.

| Rule | Threshold | Fired | Why it matters |
| --- | --- | --- | --- |
| `inventory_outpaces_sales` | inventory growth − revenue growth > 10 points | 6 | Unsold stock piling up usually means markdowns next year. Target fiscal 2021 (+30.5% vs +13.3%) fired a year before its fiscal 2022 margin drop; Walmart fiscal 2021 too. |
| `gross_margin_drop` | gross margin down > 2 points year over year | 5 | Markdowns, cost pressure or mix shift (Target 2022: 29.3% → 24.6%). |
| `operating_margin_drop` | operating margin down > 2 points year over year | 8 | Costs outgrowing sales (Five Below 2022 and 2024, Gap 2019). |
| `negative_free_cash_flow` | free-cash-flow margin < 0 | 4 | Store and equipment spending not covered by operating cash flow (Target 2022, Gap 2020 and 2022). |
| `weak_cash_conversion` | operating cash flow ÷ net income < 1.0 | 0 | Retailers sit well above 1 because depreciation is non-cash, so falling below is unusual. Kept as a rare-event check. |

- **Left out:** receivables growing faster than revenue. Most retail sales are paid at the till, so receivables are small and their growth noisy (Kroger fiscal 2015 +36 points); judged not a meaningful warning for retail. The receivables-vs-revenue *metric* stays, without a flag.
- **Behavior:** a rule needing a missing or not-applicable value doesn't fire. Each flag stores a plain-English detail, the numbers that triggered it, and the notes of the metrics used (53-week years, crash-test label). A company's flags are replaced on every run so a flag that stops firing disappears.
- **Verified:** stored counts match the calibration exactly; re-running a company leaves its count unchanged.

## 2026-11-24: 10-K documents saved once, as raw bytes
- **Decision:** ingest step 5 saves each 10-K in the window to `raw-filings/{TICKER}/{fiscal_year}.htm`. Skip if `filings.storage_path` is set; if the file is already in Storage (a run that crashed before updating the database), record it without downloading; otherwise download through the SEC client and upload with overwrite turned off. Files over the bucket's 50 MB limit are refused before upload.
- **Why raw bytes:** the file is stored exactly as the SEC sent it. Older filings aren't always UTF-8, and decoding at download time can silently garble characters; the parser decides the encoding.
- **Verified:** first run downloaded 21 10-Ks (47 MB); a second run downloaded none and made half the SEC requests (21 vs 42).
- **Alternatives:** storing decoded text (smaller code path, but loses the original); re-downloading when unsure (breaks the "never twice" rule).

## 2026-11-24: Parser fixtures: latest 10-K for all seven companies, gzip-compressed
- **Decision:** `npm run fixtures:save -- --write` copies each company's latest stored 10-K from Supabase Storage (not the SEC) to `tests/fixtures/filings/{ticker}-{fiscal_year}.htm.gz`. 1.3 MB in total instead of 16.1 MB raw; byte-identical once unzipped. `.gitattributes` marks `*.gz` binary.
- **What the fixtures show (input for the section parser):**
  - All seven are pure ASCII: special characters are HTML entities, so encoding isn't a problem for current filings.
  - "Item 1A" appears 4–15 times per filing (table of contents in the first 1–6% of the text, the real heading, cross-references in the text); matching the phrase isn't enough.
  - 5 to 2,577 hidden elements (`display:none`, mostly hidden XBRL facts) must be dropped.
  - 68–105 page breaks per filing, as CSS `page-break-before/after: always`; Kroger has no `<hr>` with them, so page numbering must use the CSS.
  - 31k–57k words of visible text per filing.
- **Alternatives:** raw HTML in the repo (16.1 MB working copy, readable on GitHub); downloading fixtures during tests (needs secrets in CI and the network).

## 2026-11-24: Section parser: htmlparser2, "last heading wins"
- **Library:** `htmlparser2` (v12): fast, forgiving with messy HTML, four small dependencies, and gives a plain tree we walk ourselves. Alternatives: cheerio (jQuery-style API, more dependencies we wouldn't use), node-html-parser (less strict about HTML rules).
- **Stage 1, blocks:** decode (strict UTF-8, else Windows-1252); drop `<head>`, scripts, styles, the inline-XBRL header and every `display:none` element; one block per paragraph-like element and per table row; pages counted from CSS page breaks; zero-width characters removed (Kroger uses them as spacers: 12,987 blocks → 5,341).
- **Stage 2, headings:** a candidate is a block of ≤ 250 characters that starts with "Item N". Every test-set filing lists Items 1–16 twice (table of contents, then body), and cross-references sit inside long paragraphs, so the **last** candidate per item is the real heading. A section ends at the next detected item of any number, so tiny items (1B "None", 6 "Reserved") still end the one before. A bare heading ("ITEM 1.") takes its title from the next line. Out-of-order headings produce a warning.
- **Rejected:** "first candidate followed by enough text" (tiny real items like 1B have 1–22 words after them, so the section before would run on).
- **Result:** all five target items (1, 1A, 7, 7A, 8) found in all seven fixtures, in order, with correct titles and openings; 26–155 ms per filing.
- **Page numbers** are counted from page breaks (cover = page 1), so they can differ from the numbers printed in a filing's footer. Revisit in the chunker task if citations should show printed page numbers.

## 2026-11-24: Passages of ~300 tokens; Item 8 tables skipped
- **Size:** target ~300 tokens, never over 450, no overlap. Built from whole paragraphs, split at sentence ends only when a paragraph is too long (words as a last resort). Token counts are estimates (1.33 per word; Voyage's tokenizer isn't available offline).
- **Structure:** a subheading (≤ 12 words, no sentence-ending punctuation) starts a new passage and is stored as its `heading`; text and data-table passages are kept apart; any passage under 60 tokens is merged into the next (or previous) one when it fits.
- **Tables:** a table is "data" if ≥ 30% of its non-empty cells are numeric; otherwise it's layout (bullets) and treated as text. Data-table rows are dropped in Item 8 (XBRL has those numbers exactly; the notes' text is kept) and become their own passages elsewhere (MD&A segment and comparable-sales tables).
- **Page furniture removed before chunking:** bare page numbers, "Table of Contents" links, and running headers (a short line on ≥ 8 occasions and ≥ 20% of pages, e.g. "Walmart Inc.").
- **Bugs found on real data and fixed:** cells wrapping their text in `<p>`/`<div>` (Kroger: 97% of cells) split table rows apart and broke data-table detection (Kroger 908 → 269 passages); page numbers and running headers made 110 passages under 20 tokens (now 4, all legitimate small tables or captions).
- **Result on the seven fixtures:** 1,598 passages (167–291 per 10-K, ~4,800 for 21 filings); median 120–273 tokens per section; nothing over 450; every kept paragraph appears intact in the passages (tested).
- **Alternatives:** ~500 tokens with 50-token overlap (broader citations, repeated text); keeping all tables (noisy number-only passages duplicating XBRL); skipping all tables (loses MD&A tables).

## 2026-11-24: sections and chunks tables; ingest step 6 fills them
- **Schema:** `chunks` stores a page range, heading, kind, word and token counts; copies `company_id`, `fiscal_year` and `item` so search filters on one table; `search_text` is generated from heading + content with English stemming. Unique (filing, item) and (section, chunk_index); RLS read-only for the browser key. `embedding vector(1024)` stays empty until milestone 3, with `embedding_model` required whenever it's set.
- **Vector index deferred** to milestone 3, when the distance measure (and possibly half-size vectors) is chosen.
- **Stemming caveat (seen in the test):** "competitive" and "competition" share a stem; "competitors" doesn't. Keyword search alone misses some variants, one reason search will combine keywords with embeddings.
- **Step 6 (parse):** for each downloaded 10-K in the window not yet parsed (or all with `--reparse`), read it from Storage, parse and chunk it, replace its sections and chunks, then mark it parsed; missing items are warnings, not failures.
- **Result:** all 21 stored 10-Ks (fiscal 2023–2025) parsed with all five items, including the 14 the parser was never developed against; 105 sections, 4,874 passages (262 tables), average 198 tokens, 15 MB; database 46 MB.
- **Alternatives:** joining to `filings` for the year at search time; creating a cosine HNSW index now.

## 2026-11-24: Open issue: stock splits leave older per-share values unadjusted
- **Finding:** "latest reported" only adjusts years that a post-split 10-K re-reports (a 10-K covers three years of earnings). Older years keep pre-split values. Walmart (3-for-1, February 2024): fiscal 2020 diluted EPS $4.75 on 2.85B shares, fiscal 2021 $1.62 on 8.4B shares, a false −66% drop. Kroger (2-for-1, 2015): fiscal 2012 $2.77, fiscal 2013 $1.45.
- **Not a storage bug:** `financial_facts` holds exactly what was reported. The fix belongs where values are compared.
- **Options for the ratio engine task:** (a) detect splits from periods reported both before and after (value ratio ≈ 2, 3, 1.5…) and scale earlier per-share and share-count values by that factor, which uses only XBRL numbers; (b) mark per-share comparisons across a detected split as not comparable; (c) both: adjust when the ratio is clean, otherwise mark not comparable. The SEC's split-ratio tag isn't among the stored annual facts for any test-set company, so detection has to come from the overlapping values.

## 2026-11-24: Retail profile: 12 metrics, tag orders from real data
- **Metrics:** revenue growth, gross margin, operating margin, net margin, inventory turnover, days inventory outstanding, current ratio, cash conversion (operating cash flow ÷ net income), free-cash-flow margin, diluted EPS growth, return on assets, receivables growth vs revenue. Stored as plain numbers (fractions for percentages); a non-positive denominator gives "not applicable" with a reason, never a division by zero.
- **Tag orders (checked on fiscal 2019–2025 for all 7 companies):** `Revenues` before contract revenue, because for Walmart it's total revenue ($681.0B vs $674.5B in fiscal 2024, the difference being membership and other income); `ReceivablesNetCurrent` before `AccountsReceivableNet`, because Walmart's balance-sheet receivables are $9.98B and the other tag ($4.4B) is a component; `NetIncomeLossAvailableToCommonStockholdersBasic` as a fallback for Target's fiscal 2019.
- **Notes on tags:** Kroger's only cost-of-sales tag excludes depreciation, so it's used with a "not directly comparable" note; Kroger's capex tag may include intangibles; `ProfitLoss` includes noncontrolling interests.
- **Expected gaps ("not applicable"):** inventory for Kroger (no standard tag in any filing since 2019, likely a company-specific tag the SEC's company facts don't include) and Adobe; receivables for Target and Five Below (none reported). Coverage report (`npm run profile:coverage`): every other input resolves in all 7 years for every company.
- **Gross margin uses total revenue**, the same definition for every company. Some retailers quote margins on net sales instead, so figures can differ slightly from a company's own.
- **Alternatives:** gross margin only where `GrossProfit` is tagged (only Gap, Adobe and some years of Five Below and Costco do); dropping Kroger's cost of sales (strictly comparable, but no margins for the grocer).

## 2026-11-24: Non-retail companies get the "unprofiled" sector profile for now
- **Decision:** SIC 5200–5999 (retail trade) → `retail`; anything else, like Adobe (7372) → `unprofiled`.
- **Why:** v1 only has a retail profile; the label makes the crash-test case explicit. How the ratio engine treats `unprofiled` is decided in the profile task.

## 2026-11-24: Bare-bones frontend before milestone 3
- **Decision:** build an unstyled frontend now (the app is called "Filer" on screen), before search and Q&A: a landing page ("Filer", a company search box, a year-range slider) and a results page that lists everything the pipeline produces for the chosen company and years. Visual design (the mockup) comes later, in milestone 4.
- **Why:** frontend work takes many small rounds of "do I like this?", so starting early spreads it out. A plain page also shows exactly which features exist today, and which numbers clutter the screen or are missing, before any design effort goes into them.
- **Search reads, it doesn't fetch:** pressing Enter only reads rows that `npm run ingest` already wrote (no SEC or AI calls), so the page is fast and costs nothing. Loading new companies on demand stays out of scope for v1.
- **Year slider:** two handles over the company's downloaded 10-K years only. If the downloaded years have a gap (e.g. 2020, 2021, 2023), the slider covers only the latest unbroken run, so a range with a missing year can't be picked.
- **Data access:** pages read Supabase on the server with the publishable (read-only) key; the secret key is never used by the web app.
- **Alternatives:** keeping the original order (frontend after Q&A); building the full milestone 4 design first.

## 2026-11-24: SG&A, buybacks, dividends and long-term debt shown as display-only inputs
- **Decision:** four inputs added to the retail profile and shown in Key financials, with no metric built on them yet (`displayOnly: true`); the XBRL tag column is removed from the page (the tag shows on hover).
- **Tag orders (fiscal 2019–2025, all seven companies):** SG&A `SellingGeneralAndAdministrativeExpense`, then `OperatingExpenses` with a note (Gap reports one operating-expenses line; Adobe's includes R&D). Kroger has no standard SG&A tag, so it shows "—". Buybacks `PaymentsForRepurchaseOfCommonStock` for all seven. Dividends: common-stock dividends, then all dividends (Gap; Costco before 2021); Five Below and Adobe pay none. Long-term debt: noncurrent first, then Target's tag including finance leases, then Adobe's total including the current portion, each with a note.
- **Why display-only:** which ratios to build from them (SG&A as a share of revenue, shareholder payout, debt to assets...) is a separate choice.
- **Alternatives:** adding metrics at the same time; summing Adobe's sales-and-marketing and G&A lines (the profile has no sums, and Adobe is only the crash test).

## 2026-11-24: Citations open the 10-K in a side panel
- **Decision:** each cited claim in an answer gets a small book icon. Clicking it opens a panel on the right that shows the whole 10-K section the passage comes from, rebuilt from the stored passages, scrolled to the cited passage and highlighted, with the page numbers and a link to the original filing on sec.gov. The panel can be collapsed.
- **Why rebuild from passages:** we already store every passage of Items 1, 1A, 7, 7A and 8 in order, with pages, so the panel needs no new data and the highlight is exact (the citation points at a passage id). Showing the SEC's own HTML in a frame would need locating the passage inside raw HTML, and sec.gov may refuse to be framed.
- **Alternatives:** a popup with just the cited passage (no context); linking straight to sec.gov (no highlight, leaves the app).

## 2026-11-24: Embeddings with Voyage voyage-4, 1024 dimensions
- **Model:** `voyage-4` (Voyage docs checked 2026-11-24): 1024 dimensions by default, matching `chunks.embedding vector(1024)`; $0.06 per million tokens with the first 200M tokens free per account. All 4,874 passages are about 1M tokens, so embedding them uses ~0.5% of the free tokens.
- **Text embedded:** each passage prefixed with its section title and subheading (e.g. "Item 7. Management's Discussion… — Gross profit rate"), so a passage that never names its topic is still found by it. `input_type` is "document" for passages and "query" for questions.
- **Requests:** at most 128 passages or ~50,000 estimated tokens per request (Voyage allows 1,000 inputs and 320K tokens); retries with backoff on 429 and 5xx; a hard cap on requests per run. Voyage's docs don't state limits for accounts without a payment method (they're known to be very low); with a card the limit is 2,000 requests and 8M tokens a minute, and the free tokens still apply.
- **Where it runs:** step 7 of `npm run ingest`, only for passages without an embedding; a filing becomes `embedded` when all its passages have one. Re-parsing deletes the passages, so they're embedded again.
- **Result (2026-11-24):** all 4,874 passages embedded in 42 requests and every filing marked `embedded`; Walmart's 855 passages were 186,143 Voyage tokens, so the test set is roughly 1M of the 200M free. Stored vectors have length 1.0 (normalized), so cosine similarity equals the dot product. Sanity check: "Why did gross profit margin change?" against Walmart fiscal 2025 ranks the MD&A "Margin" passage first and the executive-officer list last.
- **Alternatives:** `voyage-4-lite` (cheaper, a little less accurate; cost isn't a constraint at this size); `voyage-finance-2` (finance-tuned, but older, no free tokens beyond 50M, fixed 1024); the Batch API (33% cheaper but free tokens don't apply).

## 2026-11-24: Hybrid search: one Postgres function, rank fusion, no vector index yet
- **Decision:** `search_chunks(query_embedding, query_text, company, from_year, to_year, match_count, items)` builds two ranked lists over the company's passages in the year range (closest embeddings by cosine distance; full-text matches by `ts_rank_cd`), takes the top 4× `match_count` of each, and merges them with Reciprocal Rank Fusion: score = 1/(60 + meaning rank) + 1/(60 + keyword rank). Returns at most 50.
- **Why rank fusion:** cosine similarity and keyword rank are on different scales, so adding them would need tuning; ranks combine without any. A passage near the top of both lists wins (maximum score 2/61 ≈ 0.0328).
- **Keywords are OR-ed:** questions are prose, so requiring every word would miss most passages; "&" from `websearch_to_tsquery` becomes "|" (negations kept), and passages matching more words still rank higher.
- **No vector index:** one company over a few years is ~800 passages, so exact distance takes milliseconds and is always complete. An approximate HNSW index combined with the company filter can silently return fewer passages than asked for. Revisit if the data grows a lot (pgvector 0.8's iterative index scans address the filtering problem).
- **Security:** `security invoker`, so the read-only RLS policy on chunks applies; executable by the browser key.
- **Tried on real questions (`npm run search`):** Walmart margins (top passage first in both lists), Kroger "LIFO charge" (keyword rank 1 lifted the LIFO/FIFO passage from meaning rank 6 to first), Target tariffs within Risk Factors only, Gap Old Navy comparable sales. An unanswerable question ("the CEO's favorite color") still returns passages, but each sits in only one list (scores ≈ 0.016 vs ≈ 0.03), so the Q&A step must decide from the text whether the passages answer the question.
- **Known issue:** some Target passages have the running header "RISK FACTORS Table of Contents" as their subheading; harmless for search, but worth fixing in the parser before the citation panel shows headings.
- **Alternatives:** semantic search only (misses exact terms like "LIFO"); a weighted sum of normalized scores (needs tuning); an HNSW index now.

## 2026-11-24: Q&A with Claude citations over search results
- **Decision:** `answerQuestion` sends the top 8 passages from hybrid search as `search_result` blocks (source `chunk:<id>`, title like "Walmart Inc. FY2025 10-K · Item 7 · Margin (p. 35)", citations enabled), then the question. Claude's citations come back as `search_result_location` with the index of the passage, so every cited sentence maps to one stored passage, which is what the citation side panel needs. One request per question, no loop.
- **Dependency:** `@anthropic-ai/sdk` 1.14.0 (approved 2026-11-24): typed requests and replies, retries and typed errors.
- **Models (CLAUDE.md, checked in the Anthropic docs 2026-11-24):** `claude-haiku-5-5` ($0.10 / $0.50 per million tokens) while developing, about $0.001 a question; `claude-sonnet-5-5` ($2 / $10) for Q&A and final evals, about $0.02 a question. Effort `medium`, adaptive thinking (the default). Sonnet 5.5 requests carry the server-side refusal fallback (`fallbacks: "default"`); a refusal that still happens is reported as `declined`, never shown as an answer.
- **Status, not guessed from free text:** Claude is told to open with "The filings don't answer this question." or "The filings only partly answer this question." when that's the case; the code checks for those exact sentences (`not_answered`, `partly_answered`). An answer with no citations is also `not_answered`. Found in testing: asked for Costco's CEO's favorite color, Claude correctly said the filing doesn't say but cited the CEO's bio, so "any citation = answered" was wrong.
- **Prompt rules:** only the passages, no outside knowledge; figures exactly as written and no new calculations (numbers are checked against XBRL in the next task); own words, no repeated passage sentences (Haiku repeated a cited sentence before this rule); short prose; no investment advice.
- **Tried (`npm run ask`):** Walmart gross margin (Haiku and Sonnet), Kroger LIFO across three years, Target tariffs, Gap Old Navy comps plus an unanswerable forecast (partly answered), Costco CEO's favorite color (not answered).
- **Known quirks:** Haiku sometimes pastes table fragments into a sentence ("Old Navy Global 3 % 3 %"); Sonnet used bold labels and bullets despite the instruction. Formatting only; revisit with the Ask screen.
- **Alternatives:** a second, structured call to classify answered / partly / not (sturdier, one more request per question; switch to it if evals show the fixed openings are missed); custom-content documents instead of search results (same citations, less natural for retrieved passages); Opus 5.5 (stronger, but CLAUDE.md sets Haiku/Sonnet for cost).

## 2026-11-24: Number check: unique XBRL match, else the filing text, else unverified
- **Decision:** `checkFigures` pulls dollar amounts, percentages and basis points out of an answer and gives each one a status: `xbrl` (exactly one line item in `financial_facts` has that value within the rounding written, e.g. "$157 million" = 156.5–157.5M, sign ignored), `passage` (otherwise, the figure appears in the passages Claude was given), or `unverified` (neither: possibly calculated or made up). Facts come from the searched years plus the two before (each 10-K reports three years).
- **Rules learned on real answers:** the first version counted any fact of that size as a match, and coincidences were everywhere: Kroger's $113M LIFO charge (2023) matched a 2025 receivables change; "$157 million" matched 7 facts; "$1.0 billion" 11; "3%" matched a 2.5% tax-rate reconciliation line. Now:
  - dollar amounts only, with at least 3 significant digits (with 2, a unique "$1.3 billion" match was an unrelated deferred tax asset);
  - percentages and basis points are checked against the text only (companies define their own ratios; Walmart's gross profit rate is of net sales, ours of total revenue);
  - a year in the same sentence narrows the facts to that fiscal year or the one before ("fiscal 2026" is our 2025 for Walmart);
  - the value must belong to one line item; otherwise it isn't counted as XBRL and the result records how many items share it.
- **Result after the fix:** Kroger's LIFO charges for 2022–2024 match `InventoryLIFOReservePeriodCharge` in the right years; Walmart operating income matches `OperatingIncomeLoss`; ambiguous and coarse figures are verified from the text instead; no unverified figures in four test answers.
- **What the badge can claim:** "matches XBRL" = the only reported line item with that value; "quoted from the filing" = present in the cited text; "unverified" is shown, never hidden.
- **Alternatives:** comparing percentages with our ratios (wrong when definitions differ); asking Claude to tag each figure with its XBRL concept (the AI would be checking itself); a fixed relative tolerance such as 1% (ignores how precisely the answer stated the number).

## 2026-11-24: answers table: everything needed to review an answer later, private
- **Decision:** one row per answered question (migration 20261124233000): company, year range, question, status, full answer, `segments` (the answer split where citations start and stop, to redraw citation icons), `citations` (cited passages with their text), `passages_sent` (every passage Claude saw, with its search ranks), `numbers_checked` (counts plus each figure's status and matched concept), model, stop reason, tokens and latency.
- **Why these beyond the draft:** the year range and status are needed to reuse or evaluate an answer; `passages_sent` tells "search didn't find it" apart from "Claude didn't use it"; cited text is copied because re-parsing a filing replaces its passages and their ids.
- **Private:** RLS on with no policy and no grants for the browser key (checked: "permission denied for table answers"); only scripts and server code with the secret key write and read it. People's questions aren't public data.
- **Every result is stored:** `npm run ask` saves each answer, including "not answered" ones and the no-passages case, so evals can count admitted unknowns.
- **Alternatives:** a public read policy (exposes what people ask); storing only passage ids (breaks after a re-parse); a separate citations table (more joins for no current need).

## 2026-11-24: POST /api/ask: one server route, guarded before any paid call
- **Decision:** `src/app/api/ask/route.ts` takes `{ ticker, question, fromYear, toYear }` and runs `handleAsk` (lib/qa/ask.ts): validate → reuse a recent identical answer → daily cap → search → Claude → number check → save. The response has numbered sources and the number check, in the same shape for new and reused answers. Runs on the server only, so the secret Supabase key and the Anthropic and Voyage keys never reach the browser.
- **Guards, cheapest first:** bad input → 400 and unknown ticker → 404 before anything is paid for; 5 questions a minute per visitor address (kept in server memory, so rough across instances); at most 50 new answers per UTC day across everyone (`ASK_DAILY_LIMIT`), counted from the `answers` table so it holds across instances (≈ $1/day on Sonnet, with the Claude Console spend limit as a second backstop); one capped Voyage client per request; `maxDuration` 60 s.
- **Reuse:** the same question (ignoring case and spacing) for the same company, years and model within 30 days returns the stored answer with no AI call (0.5 s instead of ~9 s in testing). Declined and cut-off answers are never reused.
- **Model:** Haiku while developing, Sonnet when deployed (`NODE_ENV`), overridable with `ASK_MODEL=haiku|sonnet`, per CLAUDE.md.
- **Errors:** a Voyage or Claude failure → 502 with a plain message; details go to the server log only, never to the browser.
- **Tried on the dev server:** new question 200 (9.5 s), repeat 200 cached (0.5 s), 400 / 404 / 400 for missing question, unknown ticker and non-JSON, 405 for GET, 429 on the sixth quick request.
- **Alternatives:** a Server Action (tied to a form; a plain JSON route is easier to test and reuse for evals); a shared rate limiter such as Redis (another service; the database-backed daily cap covers cost, which is what matters); streaming the answer (better feel for long answers; revisit with the Ask screen).

## 2026-11-24: Running headers with page numbers are page furniture (parser fix)
- **Finding (milestone 3 check):** Target's 2025 10-K prints "TARGET CORPORATION 2025 Form 10-K 51" (page number changing) and lines like "RISK FACTORS Table of Contents" on every page. The repeat detector compared exact text, so these survived and became the subheading of 38 of Target's 172 passages. Because subheadings go into both the keyword index and the embedded text, unrelated passages (gift cards, stock compensation) matched questions mentioning "Target" or "2025".
- **Fix:** repeats are counted on the line with its numbers blanked ("TARGET CORPORATION # Form #-K #"), only for lines that contain letters; short lines containing "Table of Contents" are dropped. Same thresholds as before (8 times and 20% of pages).
- **Effect:** fixture audit 38 → 0 furniture subheadings, the other six fixtures unchanged passage for passage; all 21 filings re-parsed and re-embedded (Target 493 → 480 passages, every other company identical; 1.05M Voyage tokens, still within the free tier; coverage still 21/21). The buyback passage went from 7th to 1st by meaning within Target's fiscal 2025.
- **Alternatives:** stripping only the "Form 10-K" pattern (too specific to one filer); ignoring subheadings in search (loses useful topic words like "Share Repurchases").

## 2026-11-24: Retrieval fixes from the milestone 3 check
- **Diagnosis first:** each miss was traced to where the needed passage ranked before changing code.
- **Tables stay with their lead-in:** Gap's "…comp sales by brand is as follows:" was chosen but the table itself ranked 10th. When a chosen passage is directly followed by a table in the same section, that table is added right after it (at most 4 added).
- **Each year searched on its own, then years take turns:** Target's top 8 held 7 fiscal 2024 passages. Taking turns from one shared ranked list still dropped Kroger's 2025 LIFO explanation, although it ranks first within its own year. Now one embedding, one search per year, 4 slots per year (8 for two years, up to 12).
- **Deeper candidate lists:** with 4 slots, search_chunks only looked at 16 keyword matches, so a passage at keyword #19 got no keyword credit; each search now ranks at least 12 candidates (48 per list) before keeping its top few.
- **The company's own name is left out of the keyword search:** every passage searched is that company's, so "Target" in the question matched nearly all of them and pushed the buyback passages to keyword #19 and #24. Without it they rank 1st and 2nd. The meaning search still gets the full question.
- **Alternatives:** sending more passages (costs more, and the right one still ranked 16th); asking Claude to request more passages in a loop (more calls, CLAUDE.md prefers no loops); a reranking model (another service; revisit in milestone 5 if evals show a need).

## 2026-11-24: Milestone 3 check passed: 10 of 10 correct, cited answers
- **Check:** `npm run check:questions` runs 10 hand-written questions (all six retailers; margins, buybacks, membership fees, LIFO, operating profit, comps, store growth, tariffs, plus two the 10-K can't answer) through the same pipeline as POST /api/ask on Sonnet, with reuse of stored answers off. Report: `docs/checks/milestone-3-questions.md`.
- **First run:** 8 complete, 2 incomplete but honestly marked "partly answered" (Gap comps, Target buybacks), no wrong statements, no unverified figures.
- **After the parser and retrieval fixes:** 10 of 10 correct and cited, each reviewed against its cited passages; 0 unverified figures. Cost of all runs about $0.75.

## 2026-11-24: Ask screen with citation side panel (milestone 4)
- **Decision:** the results page's Ask section is a Client Component (`components/ask-panel.tsx`) that posts to `/api/ask` for the company and years on the page. Each cited part of the answer ends in a book button numbered like the source list; clicking it opens a panel on the right with the whole 10-K section, scrolled to the cited passage and highlighted, plus page numbers and a link to the filing on sec.gov. The panel closes to a "Show source" tab on the right edge; on phones it fills the screen.
- **Section data:** `GET /api/section?passage=<id>` returns the filing, the section's item, title and pages, and all its passages in order, read with the publishable key (10-K text is public). Switching to another citation in the same section only moves the highlight; another filing's section is fetched.
- **Shown plainly:** status notes for partly answered, not answered, declined and cut-off answers; the number check line with any unverified figures named in red; the model, and whether an earlier identical answer was reused. `**bold**` labels in answers render as bold (pure helper `splitBold`).
- **Kept bare-bones** to match the milestone 2.5 pages; the mockup-based design pass is the user's call.
- **Alternatives:** opening sec.gov in a new tab (no highlight, leaves the app); a popover with only the cited passage (no surrounding context); fetching the section straight from the browser with supabase-js (works with RLS, but a route keeps the browser free of database query code).

## 2026-11-24: Keep the bare-bones look; no mockup design pass
- **Decision:** the plain milestone 2.5 pages are the design. The mockup-based design pass and the separate Overview styling task are dropped from milestone 4; its "done when" becomes: the three screens work with real data in the bare-bones layout and every page is usable at phone width.
- **Why:** the user prefers it after using it: it shows exactly what the tool has, with nothing decorative between the reader and the numbers and citations.
- **Alternatives:** applying the mockup's styling (the original plan).

## 2026-11-25: Risk Factors comparison: code finds the changes, Claude explains them
- **Decision (user's choice, option B):** code splits each year's Item 1A into individual risks, matches last year's to this year's and computes the exact word-level changes; Claude (Haiku, Batch API) only summarizes each change in plain English and rates how material it is. No change can be invented or missed, and wording shifts like "could require" → "has required" are found by a diff, not noticed by a model.
- **Splitting:** the parser now remembers emphasis (a block counts as bold/italic when ≥ 90% of its letters are). Risk titles are emphasized sentences of 4–75 words; short emphasized lines without end punctuation are category headings. Kroger has no title sentences, only ALL-CAPS headings, so when a section has fewer than 3 titles each heading starts a risk. Fixtures: 14–37 risks per filing.
- **Matching:** identical titles (ignoring case, punctuation, spacing) first, then the best word overlap of title and opening 60 words, greedily, at ≥ 0.45; leftovers are added or removed. Identical full text → unchanged, else modified.
- **Diff:** longest common subsequence over words after trimming the shared start and end; above 6M word pairs a risk counts as fully rewritten. Changes that only swap numbers (years, note references) are flagged so they don't need an AI summary.
- **FY2024 → FY2025 on real filings:** Target added 3 risks (business transformation, Roundel ad network, shareholder activism); Gap added an AI risk and folded two debt risks into its indebtedness risk; Costco added an ESG risk and moved ESG wording out of its regulation risk; reworded titles matched (Gap "Trade matters may disrupt our supply chain." → "Trade matters, including the imposition of tariffs…").
- **Alternatives:** Claude comparing whole sections and quoting both years (simpler, but can miss changes in a 13,000-word section); embeddings for matching (word overlap was enough on the test set).

## 2026-11-25: risk_changes table, Haiku summaries in one Message Batch, What changed screen
- **Table (approved):** one row per risk per pair of consecutive fiscal years (migration 20261125090000): kind (added, removed, modified, unchanged; unchanged kept so the screen can count them), category, both titles and texts, pages, match similarity, the word diff and its counts, a numbers-only flag, a `change_key` fingerprint, and Claude's `summary`, `materiality` (high / medium / low) and model. Public read-only like the other filing data; only the pipeline writes it.
- **Summaries:** `npm run risks` builds every pair's rows, reuses a stored summary when the change_key matches (re-runs don't pay twice), and sends the rest as one Message Batch (half price; CLAUDE.md: bulk jobs use Haiku and batches). Each request returns JSON `{summary, materiality}` enforced by a schema; the prompt says to use only the text given and defines materiality (high: new or removed risk of substance, or wording showing a risk materialized, like "could affect" → "has affected"). Numbers-only changes get a fixed summary and no AI call. Polling is capped at 240 checks (an hour at 15 s); a failed request is stored without a summary and retried next run.
- **Screen:** the results page shows each pair whose later year is in the selected range: new, removed, then reworded risks, most material first, with the summary; the exact wording changes (struck through → underlined) and full texts behind toggles; unchanged risks counted.
- **Result (2026-11-25):** all seven companies, 14 year pairs, 347 rows; 260 summaries (37 reused on the second run), 0 failed; each batch finished in about 3 minutes. Spot check on Walmart: the tax and trade risk now says tariffs have already hit margins (rated high); a removed parenthetical is rated low with a summary saying nothing substantive changed. Possible improvement: show a few words of context around each wording change.
- **Alternatives:** storing only changed risks (no "N unchanged" count); calling Claude per change without a batch (twice the price, no benefit for a job nobody waits on); a separate summaries table (one more join for no current need).

## 2026-11-25: Q&A eval: 58 cases, programmatic checks plus an Opus judge; Sonnet 79.3%, Haiku 75.9%
- **Built with the Claude API skill's build-eval guide**, with the user's sign-off on the cases (58: the 10 milestone-3 questions, 30 numeric questions generated from XBRL, 10 a 10-K can't answer, 8 explanation questions) and on the grading after a pilot.
- **Grading:** `correct` (headline): numeric = the expected XBRL figure stated within the answer's own rounding AND shown in a cited passage (so a figure recalled from memory doesn't count); unanswerable = the app says the filings don't answer; others = answered with no claim judged unsupported. `supported`: an Opus 5.5 judge (not a model under test) rates each cited claim against its passage (supported 1, partly ½, unsupported 0), with structured output, the full answer for context, and the text treated as data; it passed five known negatives including an injected instruction. Also `answered` (wrong refusals) and unverified figures.
- **Runner:** the guide's scaffold calling the real `handleAsk` pipeline (stored-answer reuse off, saves captured so eval runs stay out of the answers table and its daily cap); resume, backoff, per-case time limit, served-model check, and a harness fingerprint the user approves before any run after the runner or grader changes. Results are files plus a report; the planned `eval_results` table was dropped.
- **Two grader fixes found by reading results, each followed by a re-run:** the pilot judge misread a cited excerpt without its sentence ("sales were $134,058 million" without "Excluding fuel"), so the judge now sees the full answer; the first full run graded Costco's "$7,367 … presented in millions" as thousands, so a bare amount now counts in a scale only when the answer states it. First full run (old grader): Sonnet 77.6%, Haiku 74.1%.
- **Final (one run each):** Sonnet 79.3% ± 10.4, Haiku 75.9% ± 11.0; both 10/10 on unanswerable questions; judged citation support 98.1% and 99.3%; $0.0135 vs $0.0009 per question; full comparison about $2.10 including the judge.
- **Findings:** the model gap is within the noise, so Haiku is a credible cheaper option. 9 of Sonnet's 12 misses are figures only in Item 8 statement tables, which search excludes because XBRL has them: the app declines honestly. Proposed fix: send the company's key XBRL figures to Claude as a citable source, then re-run this eval to measure it. Known quirk: Claude's own roundings ("about $29.3 billion" from $29,348 million) count as unverified figures.
- **Alternatives:** Haiku as judge (cheaper, but a model under test); pairwise Sonnet-vs-Haiku judging (fits a comparison, but absolute scores are needed for the README); 2 runs per case (±9 points instead of ±11, twice the cost).

## 2026-11-25: Reported XBRL figures as citable sources for Q&A: eval 79.3% → 100% (Sonnet), 75.9% → 98.3% (Haiku)
- **Decision:** `handleAsk` loads the company's facts first and turns the 16 Key financials figures for each fiscal year asked about into short citable passages ("Target reported net income for the fiscal year ended January 31, 2026: $3,705 million (XBRL us-gaap:NetIncomeLoss)"), sent after the search results. Same profile and tag order as the Key financials table; exact amounts with units; negative ids so they never collide with stored passages; the prompt says to quote and cite them for figures; the side panel shows an XBRL citation as the figure and its tag. The same facts still check the answer's numbers.
- **Why:** the eval showed 9 of Sonnet's 12 misses were figures only in the Item 8 statement tables, which search excludes because XBRL holds them exactly. This keeps CLAUDE.md's rule: the number comes from XBRL, Claude only quotes it.
- **Measured on the same 58 cases (variants v2, v3):** Sonnet 100% (all 12 earlier misses fixed, none broken), Haiku 98.3% (one wrong refusal); wrongly declined answerable questions 7 → 0 on Sonnet; judged citation support unchanged (98.6%, 99.6%); Costco answers now state units ("$13,335 million").
- **Costs and caveats:** about 40% more input per Sonnet question ($0.0135 → $0.0192); Haiku with XBRL ($0.0012) beats the original Sonnet on quality and price. The eval is now near its ceiling and the numeric cases became easier because the figures are sent along, so the next eval round needs harder cases. Haiku sometimes pastes the XBRL line verbatim after paraphrasing it.
- **Alternatives:** indexing the Item 8 tables as searchable passages (bulky table rows, and search could still miss them); answering numeric questions straight from XBRL without Claude (no explanation or context); sending only the figures a question mentions (needs a classifier step; 16 short lines per year are cheap).

## 2026-11-30: Numbers / Text tabs on the results page
- **Decision (user's request):** below the company details and above Key financials, two tabs split the page: **Numbers** (Key financials, Ratios, Red flags, 10-K filings and sections, All XBRL facts) and **Text** (Ask the filings, What changed). The page opens on Numbers.
- **How:** both panels render once on the server and a small client component shows one, so switching is instant and keeps state (an answer in Ask survives a trip to Numbers). The tab is recorded in the URL with `history.replaceState` (`?tab=text`, Numbers left out as the default), so a link opens straight to Text without a reload.
- **Layout:** the tab row spans the full width with the tabs on the left; the right side is kept free for the planned "Add Company to Compare" button.
- **Alternatives:** separate URLs per tab with a server round trip (loses the Ask answer when switching); tabs without URL sync (links can't open on Text).

## 2026-11-30: "View in the full 10-K" in Ask the filings
- **Decision (user's request):** the citation side panel has a "View in the full 10-K" button. It swaps the panel's parsed section for the original filing from the private `raw-filings` bucket, with the cited passage highlighted in yellow and scrolled into view; "Back to the section" swaps back. Picking another source while it's open loads that one. First built as a full-screen viewer, then moved into the side panel at the user's request: the filing's HTML wraps to the panel's width without shrinking the font, so the answer stays visible beside it. XBRL citations have no button because they aren't passages in the document.
- **How:** `GET /api/filing?passage=id` (server only, because reading the bucket needs the secret key) looks up the passage's filing, downloads the stored HTML and adds a `<base>` pointing at the filing's sec.gov folder so its images load. The page shows it in an iframe with `sandbox="allow-same-origin"` and no `allow-scripts`, and the response carries a Content-Security-Policy that allows no scripts and lets only this site frame it. The parent page then searches the filing's visible text for the passage's opening 14 words, ignoring spacing, case and curly quotes and allowing for words split across tags (`find-in-text.ts`, tested). It wraps the match in `<mark>`. If the passage can't be found, the viewer says so and shows the filing from the top.
- **Checked in the browser (Target FY2025):** an Item 7 paragraph and an Item 8 note paragraph were both highlighted and scrolled into view. The roughly 2 MB file is cached by the browser for a day, since a filed 10-K never changes.
- **Alternatives:** framing sec.gov directly (sec.gov blocks framing, and we couldn't highlight inside another site's page); linking out only (already there as "Open on sec.gov", but it loses the exact spot); the side panel alone (it shows only the parsed section, without the original layout and tables).

## 2026-11-30: The source panel makes room for itself and can be resized
- **Decision (user's request):** while the citation side panel is open on a screen 640px or wider, the page gets right padding equal to the panel's width, so the answer re-wraps beside the panel instead of running under it. The panel's left edge is a drag handle (a grey grip): drag to resize, arrow keys move it 32px, double-click resets to 480px. The width stays between 320px and leaving the page 360px, and is remembered in this browser. Phones keep the full-width panel with no handle.
- **How:** limits live in `panel-width.ts` (tested). The padding is set on `<body>` by an effect and removed when the panel closes or the component unmounts. Pointer capture keeps the drag on the handle, and during a drag the 10-K frame ignores the pointer, because otherwise an iframe swallows mouse moves that cross it. A ref, not React state, tells the move handler a drag is on, because state only updates after a re-render, so the first moves of a quick drag were ignored (found in the browser check).
- **Alternatives:** a two-column grid that includes the panel (it would mean restructuring the page around a component deep inside the Text tab); a few fixed sizes (small / medium / large) instead of dragging (simpler, but less control on wide screens); keeping the overlay (it hides the answer, which is what prompted this).

## 2026-12-01: Numbers and text pick their years separately; the year slider is gone
- **Decision (user's request, from a planning note):** searching a ticker opens the company page with no year choice. **Numbers** (Key financials, Ratios, Red flags) show the latest 3 fiscal years, and "Change Years − / +" shows 1 to 10. **Text** (Ask the filings, What changed) covers the latest 2 downloaded 10-Ks, and "+ Add FY2023" adds the next prior year. Only downloaded years can be added, and they must stay unbroken. "− Remove" goes back down to 2. What changed now shows only comparisons whose two years are both covered, so 2 years means one pair (the latest redline) and adding a year adds the pair before it.
- **Why:** XBRL history is stored for every year from one small SEC request, so numbers needn't be tied to which 10-Ks were downloaded. The 10-K text is the expensive part (download, parse, embed, summaries), so text stays on what's loaded. For now the website never downloads (Option A). Live ingestion of any SEC company is the long-term goal and would need background jobs and caps.
- **How:**
  - The page renders all available number years (up to 10) once. A client wrapper keeps the count and the year cells read it, so − / + is instant, never reloads, and leaves an answer in Ask alone. The count is in the URL (`?years=5`, default left out).
  - Text years come from the URL (`?textYears=3`), so changing them reloads the page data. Ask then starts fresh, because an answer belongs to the years it searched.
  - The label column stays fixed while a wide table scrolls sideways.
  - Year rules live in `years.ts` (tested).
- **Known limits:** footnote numbers are shared across all 10 rendered years, so a note can belong only to a hidden column. The planned "What changed shows one pair with a step-back selector" idea is covered by this instead. Clicking a search suggestion now opens the company directly, since there's no slider to set first.
- **Alternatives:** keeping a year range that drives both (the original design; it ties cheap numbers to expensive text); re-rendering the numbers on the server for each − / + (a round trip per click, and it risks resetting Ask); allowing text years with gaps (needs schema changes to Ask, search and stored answers; deferred).

## 2026-12-02: The full 10-K opens instantly
- **Decision (user's request):** "View in the full 10-K" should open at once. The panel now loads the original filing in the background as soon as a 10-K source opens, and keeps it loaded while the parsed section is showing, so switching either way is instant.
- **How:**
  - **One link per filing.** `GET /api/filing?filing=45` replaces `?passage=123`. The browser files its saved copy under the link, so per-passage links meant a second citation from the same 10-K downloaded the whole file again. `filingViewUrl` (tested) builds the link so everything that loads a 10-K asks for the same one. The copy is kept for a week (`immutable`), since a filed 10-K never changes.
  - **Loaded in the background.** The viewer is mounted when the section loads and keyed by filing, so another citation from the same 10-K only moves the highlight (old marks are unwrapped first; ours carry a `data-filer-highlight` attribute so the filing's own `<mark>`s are left alone).
  - **Hidden by covering, not hiding.** The section view sits on top of the frame. Browsers skip layout for frames that are `display:none` or invisible, and laying out a long filing took about 1.4 s when it was shown (found in the browser check). Covered, it is laid out and scrolled to the passage ahead of time; showing it took about 17 ms. `inert` keeps the covered frame away from the keyboard and screen readers. Scrolling happens inside the frame only, so the page around the panel doesn't move.
  - Fixed in passing: "Back to the section" now scrolls to the cited passage again instead of the top.
- **Cost:** each 10-K source opened downloads its filing once (about 150 KB compressed for Target FY2025), even if the full 10-K isn't viewed. Only the open source is loaded, not every cited filing, to keep Supabase egress low on a public demo.
- **Alternatives:** prefetching every cited filing (more egress for filings nobody opens); caching the cleaned HTML on the server (Next's cache isn't meant for multi-MB files, and the browser copy already covers repeat opens); storing a cleaned copy at ingest (more storage and a migration for a small gain).

## 2026-12-02: The source panel shows only the full 10-K
- **Decision (user's request):** a 10-K citation opens straight into the original filing, with the cited passage highlighted. The parsed-section view, its "View in the full 10-K" / "Back to the section" toggle and the "Open the filing on sec.gov" link are gone. The user's reasoning: the section view looked tidier, but the whole original 10-K is more useful, and it makes the sec.gov link redundant. XBRL citations still show their figure.
- **How:** the panel still asks `/api/section` for the header (company, fiscal year, Item and pages) and the filing id. The 10-K frame is kept while the next source loads, so a citation from the same filing moves the highlight without reloading, and a loading note covers the frame until the new source's details arrive, so the old filing never shows under the new header. An XBRL source covers the frame instead of removing it, so going back is instant (13 ms in the browser check). A slower answer from an earlier click is now ignored.
- **Speed fix (same day):** moving the highlight to another part of a long 10-K took about 3 s. The search itself was under 1 ms; building the searchable copy of the text took the rest, because `find-in-text.ts` grew a string with `+=` and checked `endsWith(" ")` per character, which makes the engine re-copy the whole string each time (work grows with the square of the length). It now collects characters in arrays, joins once and remembers the last space in a variable. In the browser a switch now takes about 30 ms, and a citation from another filing about 190 ms. A test with 280,000 characters guards it (the old code took 7.5 s on it and fails).
- **Left as is:** `/api/section` still returns the section's passages, which the panel no longer shows. They're small, and trimming them is a later clean-up.
- **Alternatives:** keeping the toggle with the 10-K as the default (two views to maintain for little gain); keeping the sec.gov link (the in-app 10-K is the same document, and it's highlighted).

## 2026-12-02: A site-wide 10-K panel with a book button
- **Decision (user's request):** the 10-K side panel works on every page, not only from a citation in Ask the filings. A book button in the top right corner opens it and turns into an open book while it's open. The user chose:
  - **What the book opens:** the 10-K last open, at the spot it was left; if none yet, the current company's latest downloaded 10-K. On the landing page with nothing read yet it says to open a company.
  - **A year picker** in the panel header switches between the company's downloaded 10-Ks.
  - **Remembered across reloads:** which 10-K is open, its highlighted passage (when opened from a citation) and the scroll spot of the last 20 10-Ks read, saved in this browser.
  - The FY links in the "10-K filings and sections" table now open that 10-K in the panel instead of sec.gov.
- **How:**
  - The panel moved out of Ask the filings into `FilingPanelProvider` in the root layout. A layout isn't re-rendered when moving between pages, so the open 10-K, its scroll and the panel's state carry over (checked: going to the landing page kept the same frame at the same spot). Ask's citation buttons and the filings table call it through a React context (`useFilingPanel`).
  - Closing slides the panel off-screen (`translate-x-full`, `inert`) instead of removing it, so reopening is instant and nothing reloads.
  - The viewer reports scrolling (at most every 300 ms) and the spots are kept in `panel-memory.ts` (tested; malformed saved values count as nothing saved). After a reload the 10-K isn't fetched until the book is pressed, so a visit that never opens it costs no download.
  - The year picker reads `GET /api/filings?ticker=` (read-only key; `filing-choices.ts`, tested).
  - The current company comes from the address (`/company/TGT`), not from the page reporting it: the first version waited for the page's data and a quick click said "open a company" on Target's own page (found in the browser check).
  - The button is positioned by the panel's width only while open. The server can't see the width saved in this browser, so giving the closed button that style made the first render disagree and left the button 175 px off once opened (found in the browser check).
  - Phones: the open panel is full width, so the book button steps aside and the panel's × closes it.
- **Checked in the browser (Target):** fresh book press opens FY2025; close and reopen keep the frame and spot; a reload restores FY2025 at the same spot (and the citation highlight when it came from one) in about 0.3 s; the picker switches to FY2024 and back to FY2025's saved spot; the landing page keeps the panel; phone width works.
- **Alternatives:** keeping the panel inside Ask (not reachable from Numbers or the landing page); remembering only while browsing (the user chose across reloads); a separate full-page 10-K reader (loses reading beside the numbers).

## 2026-12-02: The panel slides, and citations scroll instead of jump
- **Decision (user's request):** clicking a citation while its 10-K is open jumped straight to the passage, so the reader lost track of where they'd been taken. It now scrolls there quickly. The panel also slides in and out instead of appearing.
- **How:**
  - **Scroll:** `scroll-motion.ts` (tested) sets the timing: 300 ms plus 1 ms per 100 px, at most 650 ms, easing in and out, so a long jump still finishes quickly. The viewer drives it frame by frame (`requestAnimationFrame`) instead of the browser's built-in smooth scroll, whose speed we can't set. It stops if the reader scrolls with the wheel or a finger, so it never fights them. The first placement after a 10-K loads, and a remembered spot, are still instant, since there's nowhere meaningful to scroll from.
  - So that the reader actually sees the scroll, the 10-K is no longer covered by "Loading…" while a citation's details load when it's already the right filing (the same fiscal year in the year picker's list). A different filing is still covered, so it never shows under the new header.
  - **Slide:** the panel is now rendered (closed, off-screen) as soon as the page runs in the browser, so opening can slide it in; before, it appeared only on first open, with nothing to slide from. It isn't rendered on the server, because the server can't know this browser's saved panel width. The page's room for the panel and the book button move in step with it (200 ms, ease-out); the page's padding doesn't animate while the panel's edge is dragged, because it would lag behind the handle.
  - **Reduced motion:** a reader whose system asks for less motion gets no slide and no scroll animation.
- **Checked in the browser (Target, 1200 px wide):** opening slid the panel, the page padding and the button together over about 200 ms. Source 6 → source 5 scrolled from 50,213 to 55,669 px, with a slow start and a gentle stop, about 400 ms after the click. Not checked: a citation in another section of the same open 10-K (this answer's two FY2025 sources share one section).
- **Alternatives:** the browser's `scrollTo({ behavior: "smooth" })` (its duration isn't ours to set and differs between browsers); a fade instead of a slide (a slide shows where the panel lives).

## 2026-12-02: A book button on each risk factor
- **Decision (user's request):** every risk in What changed has a small book before its title that opens the original 10-K in the panel, scrolled to that risk with its heading highlighted. New and reworded risks open in the newer year's 10-K (the current wording); removed risks open in the older year's (the last place they appear). The button turns black while its risk is the one showing, like Ask's citation buttons.
- **How:** `risk-view.ts` gives each risk a `source` (fiscal year and the title plus text, tested), and the page passes the downloaded 10-Ks' ids by year. The panel gained `openPassage` (open a 10-K at a passage that isn't an Ask citation); it shares one code path with the year picker's `openFiling`, and the passage is remembered across reloads like a citation's. No new data or migration: the risk rows already store each risk's title and text. A risk whose 10-K isn't downloaded gets no button. The status line now says "The passage is highlighted" rather than "The cited passage", since a risk factor isn't a citation.
- **Checked in the browser (Target, FY2023–FY2025 covered):** all 40 risk buttons opened the right 10-K and found the risk (one needed a second try only because the test clicked before the first 10-K had loaded). Only the heading's opening words are highlighted, as with citations (the search uses the first 14 words).
- **Alternatives:** two buttons for reworded risks (old and new wording; more clutter, and the wording changes are already listed under the toggle); linking to sec.gov (no highlight, and the in-app 10-K replaced that link).

## 2026-12-02: Small book buttons toggle the panel
- **Decision (user's request):** the small book buttons (Ask's citations and Sources list, and each risk factor) work like a toggle. While a button's passage is showing in the panel it draws an open book; clicking it again closes the panel. Clicking a different book still switches the panel to that passage. This matches the big book button in the corner.
- **How:** the panel's shared API gained `close()`. Each small button already knew whether it was the active one; now that also picks the icon (`SmallBookIcon open`) and what a click does. Buttons carry `aria-pressed` so screen readers announce them as on/off. Closing only slides the panel away, so clicking the book again reopens it at once at the same spot.
- **Checked in the browser (Target):** a risk book, a citation book and its Sources-list entry each opened the panel with an open book, then closed it on a second click; only the active passage's books were open.
- **Alternatives:** a separate close icon next to the active button (one more control); keeping the panel open on a second click (the user wanted a quick way to put it away from where they are).

## 2026-12-18: Phase 1 plan approved — numbers for any company
- **Decision (user's request):** start working toward any SEC company, not only the seven loaded ones, in phases: (1) numbers for any company, (2) 10-K text on demand through a job queue, (3) guardrails, (4) a parser that copes with every kind of 10-K, (5) cache and cleanup. Phase 1 first because it needs no AI (free per company), a few SEC requests and no worker.
- **Choices approved for phase 1:**
  - Companies loaded from the website store only the XBRL facts the profiles use (about 600 rows instead of about 4,000), so thousands fit in the free plan's 500 MB; the seven demo companies keep everything.
  - A company's numbers load automatically when its page is visited (started by the page in the browser, so search-engine crawlers don't trigger loads).
  - Caps: 100 new companies a day for the whole site, 10 an hour per visitor; both easy to change.
  - A generic profile for every non-retail company now; banks, insurers and REITs get their own later.
- **Alternatives:** storing every fact and moving to the paid plan sooner; a "Load" button instead of loading on visit (one more click for every new company); starting with the 10-K text (needs a worker and AI spending first).

## 2026-12-18: Search covers every SEC ticker (phase 1, step 1)
- **Decision:** a new table `sec_tickers` (migration 20261218090000) holds the SEC's full ticker list (10,331 tickers), and search asks the server as you type instead of filtering a list in the browser. Companies not loaded yet are marked "not loaded yet"; their page shows the company's name and CIK and says it isn't loaded, ready for step 3 to load it from there. A ticker the SEC doesn't list is still a 404.
- **Why a table, not the SEC file on each search:** the SEC asks for few requests, and its file is 790 KB; one copy refreshed weekly costs one request a week. Too big to send to every browser, so the server searches it.
- **How:**
  - `npm run tickers:refresh` (`tickers-refresh.ts`, tested) downloads the list once, upserts every row with the same `refreshed_at`, then deletes rows with an older time: tickers the SEC dropped. A list under 5,000 entries stops the refresh before anything is written, so a broken download can't empty the table. Run by hand for now; scheduled once deployed.
  - `/api/companies/search?q=` (`company-search.ts`, tested): the query is cleaned (letters, digits and . & ' , - only; at most 60 characters), so it can't act as a wildcard or a filter. Three small database queries (ticker starts with, name starts with, name contains) narrow 10,000 rows to a few dozen candidates; the existing ranking rules order them, with a new tie-breaker: loaded companies first (for "target", Target Corp before Target Group Inc.). A loaded company opens under its stored ticker, and its share classes (BRK-A / BRK-B) collapse into one result.
  - The search box waits 150 ms after the last keystroke, and only the newest answer is used, so a slow early reply can't overwrite a newer one. Enter pressed before suggestions arrive asks first, then opens the best match.
- **Measured:** 0.6–0.9 s per search from the dev machine (two round trips to the database); fine for now, and a single database function could halve it later. The first refresh took 88 s, mostly database writes in 11 batches; fine for a weekly job.
- **Noticed, not fixed:** Next.js reports that the site-wide 10-K panel reads the address (`usePathname`) outside a `<Suspense>` boundary in the root layout (from 2026-12-02); it's a development warning, not a broken page.
- **Alternatives:** sending the whole list to the browser (about 150 KB compressed on every visit); Postgres full-text or trigram search (better for typos, but an extension and more to explain, for 10,000 short names); calling the SEC on each search (against its request limits).


## 2026-12-18: Generic and financial profiles replace the retail crash test (phase 1, step 2)
- **Decision:** every company now gets a profile that fits it, chosen from its SIC code: retail (5200–5999, unchanged), **financial** (6000–6411: banks, lenders, brokers, insurers) or **generic** (everything else). The old "unprofiled" crash test, which applied retail metrics to Adobe, is gone. REITs (6798) use generic with a caveat that funds from operations isn't computed.
- **Generic profile:** retail's tag lists and formulas wherever they fit (the same objects, so tested once), with descriptions rewritten where they mentioned stores. New inputs: R&D, cash, total liabilities, shareholders' equity. New metrics: return on equity, liabilities to assets, long-term debt to equity, days sales outstanding. Days inventory outstanding was dropped (inventory turnover stays, for companies that hold stock).
- **How the tags were chosen:** the XBRL of seven varied companies (Apple, Microsoft, J&J, Exxon, Caterpillar, NextEra, JPMorgan), fiscal 2019–2025. J&J and Exxon report no operating income line, and Exxon and NextEra no cost of sales: those metrics say "not applicable" rather than being estimated. J&J and Caterpillar report equity only including noncontrolling interests (fallback, with a note). Adobe files R&D under a software-specific tag. Interest expense is too unevenly reported to use.
- **Red flags, calibrated** on those companies plus Adobe, fiscal 2012–2025 (98 non-bank company-years); each rule fires in at most about 1 year in 10, on real events:
  - profit but negative operating cash flow (0 times); operating cash flow below 0.8× net income (1: J&J FY2023, the Kenvue gain);
  - receivables growth − revenue growth > 20 points (6) and inventory growth − revenue growth > 15 points (4), both only when the balance is at least 5% of revenue. The first run had no size test and fired 13 times on Apple's and Microsoft's tiny inventories;
  - gross or operating margin down more than 3 points (5 and 9: Microsoft's Nokia year, Adobe's move to the cloud, Caterpillar's downturns); negative free cash flow (1: Exxon FY2020).
- **Financial profile:** the first calibration showed JPMorgan firing the cash-flow flags in 7 of 9 years, because a bank's operating cash flow moves with lending and deposits. So financial companies get generic cut down to revenue growth, net margin, EPS growth, return on assets and equity, and liabilities to assets, with no red flags yet. Net interest margin, efficiency and capital ratios, and an insurer's combined ratio need their own inputs later.
- **Stale ratios:** the ratio step now deletes a company's ratio rows for metrics its profile no longer defines (Adobe had 19 left from the crash test). An unknown profile id falls back to generic, labeled, instead of retail.
- **Alternatives:** separate profiles per industry now (tech, energy, industrials: more to calibrate before any company can load); a note on bank pages instead of a reduced profile (would still show misleading ratios and flags); computing operating income from pre-tax income (a different number, against the rule that numbers are never estimated).

## 2026-12-18: Opening a company's page loads its numbers (phase 1, step 3)
- **Decision:** visiting a company that isn't loaded starts a numbers-only load from the page itself; after a few seconds the page turns into the full report. Approved choices applied: loads start in the browser (crawlers don't run that code), and only the facts the profile reads are stored.
- **How:**
  - `numbers-run.ts` (tested on the Walmart fixtures) runs steps 1–4 of the pipeline: submissions, company facts, ratios and red flags. No 10-K downloads, parsing, embeddings or AI. It records the 10-Ks of the latest 10 fiscal years that are on the SEC's first page of filings, without fetching older pages, since the numbers don't need them. It's logged in `ingestion_runs` with `{mode: "numbers", source: "web"}`.
  - Facts are filtered to `conceptsUsedBy(profile)`, which is the profile's input tags plus the engine's split-detection tags (diluted shares, total assets). A test checks the ratios come out identical to a full run. Apple: 453 facts stored out of about 8,600 annual ones.
  - `web-load.ts` (tested with fakes) decides whether to run. Already loaded → nothing. Not in the SEC's ticker list → not found. A load started under 2 minutes ago → "loading", and the page asks again every 3 seconds. Requests that arrive while a load runs on the same server share it. Errors are summarized for the visitor, so no internal detail leaks; a company the SEC has no XBRL data for (funds) gets its own message.
  - `POST /api/companies/[ticker]/load` connects that to Supabase (secret key, server only) and the SEC (at most 10 requests per load).
- **Measured:** Apple took 9 s (3 SEC requests); JPMorgan 4 s, and two simultaneous requests for it shared one run; SPY (an ETF) got "no XBRL financial data" after 3 requests; a known company or an unknown ticker answered in 0.2–0.3 s without a run.
- **Known gaps, for later steps:**
  - No caps yet, so **don't deploy before step 4**: anyone could trigger loads.
  - Two servers could both start a load if their requests arrive within the same instant; the 2-minute check only covers loads already logged.
  - A company the SEC has no financial data for keeps its company row and shows an empty report (SPY); step 6 adds a clearer message.
  - Big filers' first page of filings covers little time (JPMorgan: 1 of its last 10 10-Ks), which matters only when text loading arrives.
  - Vercel's time limit for a request will need checking at deploy (9 s here).
- **Alternatives:** a job queue and worker now (needed for 10-K text, overkill for a 10-second numbers load); a "Load" button (an extra click for every new company); fetching older filing pages (up to 3 more SEC requests per load for nothing the numbers use).

## 2026-12-18: Guardrails on website loads (phase 1, step 4)
- **Decision:** loading new companies from the website is **off unless `WEB_LOADS_ENABLED=true`**, so a deploy that forgets the setting can't be used to load anything. When it's on, two caps apply: **10 new companies per visitor per rolling hour** and **100 per UTC day across the site** (`WEB_LOAD_HOURLY_PER_VISITOR`, `WEB_LOAD_DAILY_LIMIT`; same pattern as `ASK_DAILY_LIMIT`). Already-loaded companies always work, even when loading is off or capped. Every load is logged in `ingestion_runs` with its source and visitor key.
- **Visitors without accounts or stored IPs:** the visitor key is an HMAC of the IP with a server secret (`VISITOR_HASH_SECRET`, 16 hex characters kept). The same IP always gets the same key, so loads can be counted, but without the secret the key can't be turned back into an IP. A plain hash could: there are only about 4 billion IPv4 addresses to try.
- **How:** `web-load.ts` checks, in order: already loaded → switched off → not an SEC ticker → a load already running → this visitor's loads in the last hour → the site's loads since midnight UTC. Both counts are read from `ingestion_runs` (`params->>source = 'web'`), so they hold across servers. The page shows each refusal's message instead of the spinner. All of this is tested with fakes; `visitor.ts` is tested on its own.
- **Checked against the real database:** with loading off, Microsoft was refused (503) while Target still answered. With a test cap of 1 per visitor, Microsoft loaded and NVIDIA was refused (429). With a test daily cap of 2, Oracle was refused, and its page showed the message. A daily cap of 4 first let NVIDIA through, which was correct: the UTC day had rolled over at midnight, so only Microsoft counted. The test caps were then removed.
- **Limits of this design:**
  - Checking and starting aren't one atomic step, so a burst of simultaneous requests can pass a cap by a few loads.
  - The IP comes from `x-forwarded-for`, which Vercel sets itself. On a host that passes the visitor's own header through it could be faked, so the daily cap is the real backstop.
  - Refused attempts aren't logged, so the table can't be flooded with them.
  - Flipping the switch on Vercel needs a redeploy (about a minute).
- **Alternatives:** accounts (much more to build, and the user said not yet); a settings table for an instant switch (a migration for something an environment variable covers); counting refusals too (a flood of refusals would fill the log).

## 2026-12-19: Keeping loaded numbers fresh (phase 1, step 5)
- **Decision:** a company's numbers are **refreshed when its page is visited and they are a week old or more**. The page shows the stored numbers right away, with "Numbers last updated from the SEC: <date>", and asks the server for a refresh in the background. If the numbers changed, the page re-renders. A refresh is the same numbers-only run as a first load (3 SEC requests, no AI).
- **Why on visit, not on a schedule:** the SEC posts a company's new 10-K about once a year, and most companies are rarely opened. Refreshing only what people look at costs nothing for the rest, and needs no scheduled job. A week is short enough to pick up a new filing soon after it's posted, and long enough that a popular page costs at most one run a week.
- **Rules (in `web-load.ts`, tested with fakes):**
  - Age comes from the newest `ratios.computed_at`; every run rewrites all of a company's ratios at once.
  - A refresh counts toward the same caps as a first load, and is logged with `reason: "refresh"`.
  - It is skipped without a message when loading is switched off, a cap is reached, or a run is already going. The stored numbers are still correct as of their date, so the reader is never shown an error for a refresh.
  - A failed refresh also keeps the stored numbers (logged on the server).
  - Companies with no numbers at all (such as SPY) are never refreshed.
- **Safe for the demo companies:** the run only adds and updates facts and ratios. Re-reading submissions never touches a filing's `storage_path` or `status`, so downloaded 10-Ks and their text stay (checked on Target: 10-Ks 2023–2025 still downloaded after the refresh).
- **Checked against the real database:** opening Target (numbers from November 25) started run 95 (`source: web`, `reason: refresh`, 3 SEC requests, 336 facts, 228 ratios). The page then showed December 20, and the next visit started no run.
- **Alternatives:**
  - A nightly job over every company would refresh companies nobody looks at, and needs a scheduler.
  - Checking the SEC's filing index for a new 10-K before refreshing costs a request on every stale visit and saves little.
  - Refreshing the text (10-K downloads, embeddings) automatically would cost AI money, so that waits for later phases.

## 2026-12-19: Edge cases for any company (phase 1, step 6)
Each case was first probed read-only against the SEC: SPY, TSM, BABA, IMO and CRWV.

- **Funds and foreign filers.**
  - *Found:* SPY files N-CSR and N-CEN and has no XBRL file. TSM (IFRS tags, Taiwan dollars) and BABA (US GAAP tags, yuan) file a 20-F. All three would have loaded as an empty company.
  - *Decision:* a website load now stops after reading submissions, **before storing anything**, when there is no 10-K in the 10-year window. It explains why: a foreign company (20-F or 40-F), a fund or trust (fund forms, or no industry code), or no recent 10-K (`no-annual-report.ts`, tested).
  - The run is logged with the error `no_annual_report: <message>`, so for 30 days the server repeats the explanation without asking the SEC and without using a cap slot. Checked: TSM took 2 SEC requests once, then answered from the log.
  - The page shows these answers in gray, not red: they're facts about the company, not failures.
  - SPY's company row from step 3 stays. Its page now says why there are no numbers.
- **Other reporting currencies.**
  - *Found:* Imperial Oil files 10-Ks in Canadian dollars (15,558 CAD amounts, 1 in USD), so every input came up "not reported".
  - *Decision:* profiles' "USD" now means the company's reporting currency. That is the currency most amounts use in the latest year (`metrics/currency.ts`, tested). The engine, red flags and Key financials read amounts in it. They are shown with the currency code ("CAD 51.0B", never "$"), not converted, with a note on the page. Ratios don't depend on the currency.
  - *Checked:* IMO loaded with 168 of 285 ratios ok and 7 red flags, and its revenue reads CAD 51.0B, 51.5B and 47.1B for 2023–2025.
- **One year of data:** the engine already marks growth "not applicable" with a reason. The page now also says that only one year is available, so growth and year-over-year flags can't be computed yet. CRWV turned out to have 3 years from its first 10-K, so this was checked with tests, not live.
- **Ticker changes and reuse: a company is its CIK.**
  - When the SEC lists a ticker, the page and the load route find the company by that ticker's CIK and show today's ticker. A company loaded under an old ticker is therefore found under its new one; its next run updates the stored ticker.
  - An old ticker the SEC no longer lists redirects to the company's current ticker.
  - When the SEC gives a ticker to a different company, the old holder's stored ticker becomes `CIK<cik>`, so the new company's row can be stored (tickers are unique). The old holder is still found through its own new ticker, and is left out of the home page list.
  - Not checked live, since no loaded company has changed ticker. The typecheck covers the queries; the page and route logic has no unit test because it is all database lookups.
- **Not done (later phases):**
  - Reading 20-F filers. BABA's us-gaap facts would mostly work; TSM's IFRS tags would need a profile of their own.
  - Ask the filings and the 10-K panel still look companies up by stored ticker; they only matter for the 7 demo companies.
- **Alternatives:**
  - A `companies` column for "why no numbers" would need a migration. The run log already holds the answer.
  - Converting amounts to USD needs exchange rates from outside the filings, which breaks "numbers come from XBRL".
  - Matching by ticker only shows the wrong company after a ticker is reused.

## 2026-12-20: Text for any company: costs measured, choices made (phase 2 plan)
- **Goal:** a company without downloaded 10-Ks gets a button in its Text tab to download them. The visitor picks the years, sees an estimated Claude cost and wait time first, and the two most recent years are ticked by default.
- **Measured from this project's own history (read-only, nothing spent):**
  - The two risk-summary Message Batches of 2026-11-25 (results are kept for 29 days): 260 Haiku 5.5 summaries used 422,123 input and 44,449 output tokens. That is about 1,624 in and 171 out per summary, the largest request 6,361 tokens in.
  - Each batch took 2.4–2.8 minutes.
  - Summaries per year pair: median 18, range 11–32 over 14 pairs.
- **Claude cost (Haiku 5.5, $0.10 / $0.50 per million tokens, prices checked 2026-12-20):**
  - About $0.00025 per summary, so about $0.0045 per year pair (range $0.003–$0.008).
  - Two years (one pair) costs about half a cent; five years (four pairs) about 2 cents.
  - Downloading, parsing and embedding cost no Claude money. Voyage embeddings are about 62,000 tokens per 10-K, inside the free 200M tokens (about $0.004 per 10-K after that).
  - Ask the filings questions are billed per question as before (Sonnet, about $0.02, capped at 50 a day).
- **Decision: normal Claude calls for these summaries, not the Batch API.**
  - A visitor is waiting. A batch is half the price but usually takes about 3 minutes and may take hours, while normal calls finish in under a minute.
  - CLAUDE.md's "batch for bulk jobs" still applies to bulk jobs; an on-demand load for one person isn't one. The saving per pair would be about $0.002.
- **Decision: up to 5 years per company, and 20 10-Ks a day across the site.**
  - Space, not AI cost, is the limit. Each 10-K takes about 2 MB of the free 500 MB database (text and 1,024-number search vectors) plus about 2.3 MB of the 1 GB file storage, so roughly 200 more 10-Ks fit.
  - The user will upgrade the Supabase plan if it fills up.
- **Decision: new downloads are refused at about 90% of database space,** with a message. Companies already downloaded keep working. Removing the least-viewed text to make room is left for later.
- **Alternatives:**
  - The Batch API (above).
  - Allowing all 10 years (fills the free space in about 4 busy days).
  - Removing least-viewed text now (more to build and test before the basics work).

## 2026-12-20: The download estimate (phase 2, step 1)
- **Decision:** `src/lib/text-load/estimate.ts`, a pure tested function, turns the years a visitor picks into:
  - the 10-Ks to download,
  - the new back-to-back year pairs "What changed" will compare,
  - a Claude cost range (low, typical, high),
  - a wait time,
  - a problem message when the selection can't start.

  The two most recent years not downloaded yet are the default (`defaultYears`).
- **The figures and where they come from:**
  - About $0.00025 per summary (1,624 input and 171 output tokens on average, from the batches of 2026-11-25), at Haiku 5.5's standard $0.10 / $0.50 per million tokens.
  - 11, 18 or 32 summaries per pair (the minimum, median and maximum of the 14 measured pairs).
  - Two years cost about $0.0045 (range $0.0027–$0.0079) and take about 55 s; five years about $0.018 and about 2.4 minutes.
  - The wait uses 20 s per 10-K and rounds of 8 summaries at 5 s. These are first guesses from the 2026-11-24 runs, to be measured in step 3.
- **Found while designing:** "What changed" compares back-to-back years only, and the Text tab reads only the newest unbroken run of downloaded years. So in a pick like 2021 + 2024 + 2025, 2021 would be downloaded and never used. The estimate lists such years and refuses the selection with "Pick years without gaps". One year alone is allowed and costs nothing from Claude (no pair to compare).
- **Reuse:** pairs come from the risks pipeline's `consecutivePairs`, so the estimate and the real run can't disagree about what gets compared.
- **Alternatives:**
  - One fixed price per year: wrong for one year, which costs nothing, and hides that cost grows with pairs, not years.
  - Counting a company's risk factors before downloading: needs the 10-K, which is the thing being estimated.

## 2026-12-20: The download picker in the Text tab (phase 2, step 2)
- **Decision:** a company with no downloaded 10-K now shows a picker in its Text tab (`components/download-10ks.tsx`) instead of "No 10-K has been downloaded".
  - It lists every fiscal year with a 10-K listed for the company (the numbers load lists the last 10 years), newest first.
  - The two most recent years are ticked and marked "(recommended)".
  - The estimate updates as boxes change: the Claude cost with its range and the number of comparisons, and the wait.
  - A line says downloading costs nothing from Claude and Ask questions are billed when asked.
- **Guarding the choice in the picker, not only on the server:**
  - Once 5 years are ticked, the other boxes are disabled.
  - A selection with a gap shows the estimate's "Pick years without gaps" message.
  - The Download button is disabled until step 3 connects it ("Downloads aren't switched on yet"). The server will check the same rules again in step 3, since a page can't be trusted to enforce them.
- **Formatting:** `formatUsd` keeps fractions of a cent readable at two significant digits ($0.0045, $0.018). `formatWait` rounds to 5 seconds, or to minutes from 90 seconds. Both are tested.
- **Checked in the browser on Imperial Oil** (10-Ks listed for 2017–2025, none downloaded):
  - By default, 2024 and 2025 are ticked: about $0.0045 for 1 comparison ($0.0027–$0.0079), about 55 seconds.
  - Three years: $0.0089 for 2 comparisons, about 85 seconds.
  - With 2021 added, leaving a gap: refused with the gap message.
  - Five years: $0.018 for 4 comparisons, about 2 minutes, and the other 4 boxes disabled.
  - One year: "$0: one year has nothing to compare", about 20 seconds.
- **Alternatives:**
  - A "from year → to year" range control would make gaps impossible, but the user asked to pick the years.
  - Filling gaps automatically would download years the visitor didn't choose.

## 2026-12-20: Downloading 10-Ks from the website (phase 2, step 3)
- **Decision:** the picker's Download button asks `POST /api/companies/[ticker]/text-load` for one fiscal year at a time, newest first, sending the whole selection with each request.
  - Each request runs download → split → embed for that year (`ingest/text-run.ts`), reusing the full run's three steps unchanged. It makes no Claude calls; What changed is step 4.
  - One 10-K per request keeps each well inside a hosting time limit (`maxDuration` 60 s; measured 12–13 s) and lets the page show "Downloading FY2025 (1 of 2)…".
  - Newest first means whatever finishes is an unbroken run of years the Text tab can use, even if a later year fails.
- **Guardrails, checked on the server** (`text-load/web-text-load.ts`, tested with fakes):
  - A year already downloaded answers "done" at once (even when switched off), so a stopped download resumes.
  - Off unless `TEXT_LOADS_ENABLED` is "true".
  - The selection is checked again (at most 5, no gaps, only listed years), because a page can be edited.
  - One download per company at a time; a "running" row older than 3 minutes is treated as dead.
  - 10 10-Ks per visitor per rolling hour (the user's choice), 20 per UTC day site-wide (`TEXT_LOAD_HOURLY_PER_VISITOR`, `TEXT_LOAD_DAILY_LIMIT`).
  - Paused at 90% of the database or of file storage (`DATABASE_LIMIT_MB` 500, `STORAGE_LIMIT_MB` 1024 by default; raise them after a plan upgrade).
  - Error details are logged on the server, never sent to the visitor.
  - Hard caps per request: 5 SEC requests, 10 Voyage requests.
- **Space check (schema change, approved by the user):** migration `20261220090000_space_used.sql` adds a read-only function `space_used()` returning the database size and the raw-filings bucket's total. Only the secret key (service_role) may call it; checked live: the publishable key gets "permission denied". At the time: database 91 MB, files 47 MB.
- **Counting:** downloads are logged in `ingestion_runs` with `params.mode = "text"`. The company-load caps now count `mode = "numbers"` only, so 10-K downloads don't use up company loads.
- **Checked live on Imperial Oil:** Download 2 10-Ks → FY2025 (run 98: 115 passages, 12.8 s) then FY2024 (run 99: 112 passages, 11.7 s), one SEC and one Voyage request each. The page then showed Ask the filings over 227 passages from fiscal 2024–2025. Repeating FY2025 answered "done" with no new run; a gap, 7 years and a malformed body were refused with 400.
- **Alternatives:**
  - All years in one request: simpler, but 5 years could take over a minute, past some hosting limits, with no progress shown.
  - Counting 10-Ks instead of measuring space: no migration, but only approximate.
  - A background job queue: survives a closed tab, but needs more infrastructure; a closed tab here just leaves the finished years, and the rest resume next time.

## 2026-12-20: What changed for any company, with normal Claude calls (phase 2, step 4)
- **Decision:** after the picker's downloads, the page asks `POST /api/companies/[ticker]/risk-load` to compare one back-to-back pair of years at a time, newest first, until none remain.
  - Each request runs the same Risk Factors pipeline as `npm run risks`, for one pair.
  - Summaries are sent as normal Claude Haiku calls, 8 at a time (`risks/direct.ts` `runDirect`), in place of a Message Batch, as the user chose: a visitor can't wait minutes for a batch.
  - The pipeline didn't change: sending requests was already a passed-in dependency, so the script keeps its batch and the website plugs in direct calls.
  - The Supabase lookups moved to `risks/supabase-deps.ts`, shared by the script and the route.
- **A Compare button** shows in What changed wherever two shown back-to-back years have no comparison. It covers years downloaded before this step, a stopped run and failed summaries (retried). Its label gives the typical estimate.
- **The actual cost is recorded and shown:**
  - Every reply's token usage is added up (`totalUsage`) and priced (`costUsd`, Haiku 5.5 at $0.10 / $0.50 per million tokens, normal price).
  - It is recorded in `ingestion_runs` (mode "risks": tokens, cost, summaries, seconds).
  - Migration `20261220120000_comparison_costs.sql` adds the public view `comparison_costs` (the user's choice: shown to every visitor). It exposes only company, years, model, summaries, tokens, cost and date, summed over a pair's successful runs. Checked: the publishable key reads the view and is still refused on `ingestion_runs`, which holds visitor keys.
  - The page shows e.g. "Summarized by Claude Haiku 5.5: 24 summaries for $0.0053". Companies compared earlier by the batch script show no cost line.
- **Guardrails** (`text-load/web-risk-load.ts`, tested with fakes):
  - The same off switch as downloads.
  - One comparison per company at a time; a "running" row older than 3 minutes is treated as dead.
  - 40 comparisons per UTC day: twice the 10-K cap, room for a retry of each.
  - At most 80 Claude requests per comparison (the largest so far needed 32), and at most 6 requests per click from the page.
  - Error details are logged on the server only.
- **A pair compared with no risks found** counts as done, so it isn't retried forever. The page says Filer couldn't find separate risks in the Risk Factors section.
- **Checked live:**
  - **Imperial Oil, Compare button:** FY2024 → FY2025, 3 new and 21 reworded (6 rated high), 24 summaries. 33,118 input and 3,965 output tokens for $0.005294 in 8.7 s (the estimate said about $0.0045).
  - **Microsoft, picker end to end:** FY2025 and FY2024 downloaded (20 s and 21 s), then the comparison ran by itself, about 95 s in all. It found 0 risks: the splitter doesn't read Microsoft's Item 1A layout. That is a parser case for step 6.
- **Alternatives:**
  - Keep the Batch API: half the price, but a visitor would wait minutes with the page open.
  - Compare all pairs in one request: up to 4 × 32 summaries could pass a 60-second hosting limit.
  - Show the cost only right after the run: no migration, but later visitors wouldn't see it.

## 2026-12-20: Ask the filings for any company, in its own currency (phase 2, step 5)
- **Finding:** Ask already worked for a newly downloaded company, except for companies reporting in another currency. Imperial Oil (CAD) got no XBRL figure passages, and none of its figures could match XBRL:
  - `buildXbrlPassages` looked facts up in USD only.
  - The number check compared money only with USD facts.
  - Only "$" amounts were read as money.
- **Decision:** Ask finds the reporting currency once (`reportingCurrency`, phase 1 step 6) and passes it on:
  - The XBRL passages are built from that currency's facts and name it ("CAD 51,013 million", "CAD 8.94 per share"), so "$" in a passage always means US dollars.
  - The number check matches money figures against facts in that currency (and per-share facts in `CAD/shares`). It reads "C$51.0 billion", "US$3 million" and "CAD 1,234 million" as money. Currency codes come from a list, so a word like "LNG" before a year isn't read as money.
  - The question tells Claude when the company doesn't report in US dollars, and asks for amounts written with the code.
- **Checked live:**
  - **Imperial Oil:** "How much revenue and net income did Imperial Oil report in 2025, and why did net income change?" got revenue CAD 47,078 million and net income CAD 3,268 million (2024: CAD 4,790 million), each cited to XBRL. Numbers: 6 found, 2 match XBRL, 4 quoted from the filing, 0 unverified.
  - **Deere, never loaded before, end to end:** search → numbers loaded → picker (FY2026 and FY2025 recommended; Deere's year ends in late October) → both 10-Ks downloaded and compared in 47 s (estimate 55 s). What changed: 33 summaries for $0.0086, above the estimate's high end ($0.0079), because Deere reworded nearly every risk. Ask cited net income of $4,860 million (FY2026) and $5,027 million (FY2025) from XBRL, with 0 unverified figures.
- **Found for step 6 (parser):**
  - Deere's and Imperial Oil's Item 7 holds only 10–29 words: it points to Exhibit 13 or a later "Financial section", so Ask can't answer "why" questions from the management's discussion.
  - Microsoft's sections are cut in the wrong places (Item 1A 757 words, Item 7A 15,764), which is why its comparison found no risks.
- **Alternatives:**
  - Converting amounts to US dollars: needs exchange rates the filings don't give, and the figures would no longer match the filing.
  - Accepting any currency in the check: a USD fact could then confirm a CAD figure by coincidence.

## 2026-12-20: Edge cases for 10-Ks from the website (phase 2, step 6)
- **Running page headers (Microsoft):** Microsoft prints "Item 1A", "Item 7"… atop every page. The parser takes the last "Item 1A" block as the heading, so Risk Factors began at page 28's header: 757 words instead of 11,705.
  - **Fix:** a candidate whose exact text appears 3 or more times is a running header, not a heading (a table of contents plus the body make 2).
- **Run-in risk titles (Microsoft):** each risk is a bold sentence followed by plain text in the same paragraph, so no block counted as emphasized and the splitter found 3 risks.
  - **Fix:** `htmlToBlocks` records a paragraph's bold opening sentence as `lead`, and `splitRisks` treats a lead of 4–75 words as a title, with the rest of the paragraph starting the body.
  - **Checked on every stored company's newest 10-K:** ADBE, COST, DE, FIVE, GAP, IMO, KR, TGT and WMT find exactly the risks they had before; MSFT goes from 0 to 23.
- **Item 7 kept elsewhere in the file (Deere, Imperial Oil):** Item 7 only says "see the caption 'Management's Discussion and Analysis'" (10–29 words), so Ask couldn't answer "why".
  - **Fix:** when Item 7 has fewer than 300 words, it is read from a "Management's discussion and analysis" caption after the last numbered item, skipping contents lines that end in a page number, up to the next major caption (market risk, the auditor's report, the financial statements).
  - **Result:** Deere 8,881 words (page 33), Imperial Oil 7,022 (page 50). A parse warning records it.
- **Resume:** a year now counts as done only once it is embedded (filings.status), not once its file is stored. A year stored but not split or embedded runs again and continues from where it stopped, since every step skips finished work and embeddings are saved per batch. That also covers very large 10-Ks: a request that reaches the Voyage request cap keeps its progress, and the next request finishes the year.
- **"Download more 10-Ks":** the picker also appears in the Text tab of a company with years already downloaded, offering the rest. It lists unfinished years, uses the same no-gap rule and estimate, then compares the new back-to-back pairs. Before this, a stopped download or a company with one year had no way to continue.
- **One 10-K:** What changed says it compares two back-to-back years and only one is shown, instead of pointing to a control that might not exist.
- **Cost line:** hidden for a comparison that made no summaries. Microsoft's first, empty run showed "0 summaries for $0" after the batch script redid it.
- **Found on the way:** `npm run ingest` had been broken since phase 1 step 6. `NoAnnualReportError` used a constructor parameter property, which Next.js compiles but Node's type stripping can't run. It is now a plain field, and `erasableSyntaxOnly` in tsconfig makes the typecheck reject such syntax.
- **Checked live:**
  - Microsoft, Deere and Imperial Oil re-parsed and re-embedded with `npm run ingest -- --reparse` (534, 349 and 337 passages). Microsoft's comparison redone with `npm run risks`: 4 new, 1 removed, 14 reworded.
  - Deere, "Download more": FY2024 downloaded in 19.5 s. The browser pane closed before its comparison, and the page then offered Compare for FY2024 → FY2025 (34 summaries, $0.0078).
  - "Why did Deere's net income change in fiscal 2026?" is now answered from Item 7, page 35: production costs −$356M, taxes −$301M, price +$594M after tax; 0 unverified figures.
- **Alternatives:**
  - Following "incorporated by reference" to a separate Exhibit 13 file: none of the companies seen so far needed it (the text was in the same file), and it would mean a second download per year.
  - Detecting page headers by position on the page: the blocks don't keep layout, and repetition was enough.

## 2026-12-21: Foreign companies before the deploy (phase 3 plan)
- **Decision (user):** support 20-F and 40-F numbers and 20-F text before deploying; 40-F text after.
- **Why:** many well-known companies (TSMC, Toyota, SAP, Shell) are turned away today. Numbers need a tag list, not a new pipeline. 40-F text needs its own way of finding exhibits: Royal Bank's, BCE's and Suncor's 40-F is a cover of 1,200 to 2,600 words.
- **What a read-only check of 16 filers showed:**
  - Figures: with a rough tag list, most companies had 7 to 12 of the 12 main figures for their newest year.
  - SEC company facts lag: no figures for the newest year of TSMC (filed April 2026), Toyota (June) or Royal Bank (December). Shown as missing, never guessed.
  - CN's US GAAP facts are all under form 6-K, none under 40-F.
  - 20-F headings: 7 of 10 files have the standard Item 3, 4, 5, 11 and 18 headings in the body (TSMC, Alibaba, Novo Nordisk, SAP, Toyota, AstraZeneca, Spotify). Shell has them only in a cross-reference table; ASML and HSBC have none.
  - TSMC, ASML and HSBC have no page breaks in the HTML, so every block counts as page 1. HSBC's file is 57 MB.
- **Planned, to confirm in step 3:** store 20-F sections under the matching 10-K item (3.D as 1A, and so on) and choose the label shown from the filing's form. Search, What changed and the database check on `sections.item` then work unchanged, with no migration.
- **Alternatives:**
  - Numbers only, then deploy: sooner live, but the Text tab would be empty for every foreign company.
  - 40-F text too: each company arranges its exhibits differently, so it would hold up the deploy.
  - Storing the 20-F's own item numbers: more literal, but needs a migration, and Item 4 or 5 would mean different things depending on the form.

## 2026-12-21: IFRS numbers (phase 3, step 1)
- **Decision:** the same metrics for IFRS companies, from a second tag list (`metrics/profiles/ifrs.ts`) added after each input's US GAAP tags. Tag order compared on the saved SEC data of 24 IFRS filers.
- **Left out on purpose** (the figure is "not applicable" instead of wrong):
  - `CashFlowsFromUsedInOperations`: usually cash before tax and interest. Suncor reports only this one, so it has no operating cash flow.
  - Purchases of intangible assets alone, and raw materials alone: only parts of capital spending and cost of sales.
  - `LongtermBorrowings` when the company's noncurrent bonds are larger (TSMC: TWD 32B of loans, 927B of bonds): a new `mustCover` rule on a tag.
- **One accounting standard per year** (`metrics/standard.ts`): the newest year's standard is used for every year it covers well, so Toyota is IFRS from fiscal 2019 (re-reported when it switched) and US GAAP before. A metric that needs both years is not applicable across the switch. Key financials, red flags and Ask's XBRL passages follow the same rule.
- **One tag for both years, under IFRS only:** TotalEnergies' revenue changed tag in 2018 ($149B, then $209B under a broader definition), which would have shown as 40% growth. Both years now come from a tag they share, or the metric is not applicable. US GAAP lists were already checked for this, so they are left alone.
- **Currency:** TSMC and Alibaba add a US dollar "convenience" column for the newest year. When two currencies are close in that year, the one with more amounts over all years is the company's own.
- **Forms:** annual facts are accepted from 20-F and 40-F, and from a 6-K only for a fiscal year that ends with a listed annual report and that no annual form covers (Canadian National: all of its figures). The website passes those dates in step 2; until then 6-K facts are ignored.
- **Checked offline:**
  - 12 US-form companies in all three profiles: facts, ratios, red flags and Key financials are byte-for-byte the same before and after.
  - 28 foreign filers: right currency and plausible newest-year figures for each.
  - Red flags on 249 foreign company-years since 2016: inventory 14%, operating margin 15%, the others 6% or less. The first two are above the 1 in 10 the generic thresholds were set for (many oil, mining and chip companies in the sample). Thresholds not changed.
- **Found, for step 2:** the SEC's company facts are missing every IFRS annual report in the sample filed after 2026-03-27 (7 of 7: TSMC, Toyota, Infosys, Sony, BHP, Diageo, Royal Bank), while the US GAAP ones filed since are there (Alibaba, Microsoft, Costco, Apple, Deere). It looks like a gap at the SEC, cause not confirmed. The figures are also in each filing's own XBRL file.
- **Limits:** IFRS and US GAAP differ in what they count (leases, development costs, where interest paid goes), so an IFRS company's ratios are not strictly comparable with a US company's.
- **Alternatives:** separate IFRS profiles (would duplicate every formula and red flag); converting IFRS to US GAAP (needs figures companies don't report).

## 2026-12-21: Foreign companies load on the website (phase 3, step 2)
- **Decision:** 20-F and 40-F reports are listed beside 10-Ks with their real form, and the "foreign company" refusal is gone. Refusals stored before today are ignored, so TSMC and Alibaba don't stay blocked for 30 days.
- **Missing newest year:** when the SEC's company facts have no full-year figure for the newest annual report, the load reads that report's own XBRL file (`lib/sec/xbrl-instance.ts`), which the SEC keeps beside it (`tsm-20251231.htm` → `tsm-20251231_htm.xml`). One file is enough, because a report repeats the prior years.
- **Why trust it:** it is the same tagged data the company filed, still no AI. On five filings the SEC's file does have (Walmart, AstraZeneca, SAP, HSBC, BCE), 3,034 of 3,038 figures match exactly. The other 4 are single-day dividend and share-issue items that no metric uses.
- **How it reads:** whole-company figures only (no segment or country breakdowns), the most precise copy when a figure is repeated rounded, and the company's own tags skipped. It scans the text with patterns, so no new dependency. 8 to 48 MB files parse in about 0.1 to 0.5 seconds.
- **Never downloaded twice by the website:** a weekly refresh takes that year from the figures already stored. Limit: those are only the tags the profile read at the time, so after adding a tag, rerun `npm run ingest` for the company.
- **If the file is missing or unreadable:** the older years still load, the run logs a warning, and the page says which report's figures aren't in the SEC's data yet.
- **Page notes:** IFRS companies get a line saying their ratios aren't strictly comparable with a US company's; Toyota's also names the year it switched. The Text tab says 20-F and 40-F text isn't read yet, and the text download accepts 10-K years only.
- **Checked live:** TSMC, Toyota, Alibaba, Royal Bank, Canadian National and Shopify each loaded in 4 to 8 seconds with the newest year present. US companies' numbers are the same as before.
- **Known gaps:** Canadian National has no FY2021 (its 2021 annual figures aren't in the SEC's data and only the newest year is filled in). Toyota has no single cost of sales figure under IFRS, so its gross margin is not applicable.
- **Alternatives:** only a note about the missing year (simpler, but TSMC, Toyota and Royal Bank would show year-old numbers); an XML library (a dependency for three kinds of element).

## 2026-12-21: 20-F section parser (phase 3, step 3)
- **Decision:** a separate small module (`lib/filings/sections-20f.ts`) chosen by the filing's form, so the 10-K rules stay as they were. Designed from 13 real 20-Fs.
- **Stored under the matching 10-K item:** Item 4 as 1 (Business), 3.D as 1A (Risk Factors), 5 as 7 (MD&A), 11 as 7A (Market Risk), 18 as 8 (Financial Statements). Search, Ask and What changed then work on both forms with no migration; `itemNumber(item, form)` gives the number a reader finds in the document.
- **What differs from a 10-K:**
  - The first heading after the contents list counts, not the last: AstraZeneca and Novo Nordisk print the item's name atop every page. Those repeats, "continued" and "- 16 -" are dropped from the text.
  - Item 18 often only says "see page F-1", so statements printed after Item 19 are added to it.
- **Fixed-layout files** (TSMC, ASML, Diageo): no page breaks, and every printed line is its own box at a set height. Each page box is now a page, and lines 1.2 line heights apart are joined into one paragraph. TSMC went from no pages and 20 cut-off risk titles to 177 pages and 25 whole ones.
- **Files with no usable pages:** stored as page 1, and page 1 is never shown, so a citation leaves the page out. In a file with real pages, page 1 is the cover, which no section starts on.
- **Page numbers count from the cover,** as for 10-Ks, so they can differ from the number printed on the page (TSMC's Item 4 is p. 20 in the file, 14 in its contents list).
- **Results on the 13:**
  - All five sections in 9: TSMC, Toyota, Alibaba, SAP, Sony, Infosys, Spotify, AstraZeneca, Novo Nordisk.
  - None in 4: Shell, ASML, Diageo and BHP only have a table saying which pages answer which item. They are reported as missing, not guessed. HSBC was checked earlier and has no item headings either.
- **Thin on purpose:** AstraZeneca's and Novo Nordisk's MD&A, and Novo Nordisk's risk factors and statements, mostly refer to an annual report attached as an exhibit. Filer reads only the 20-F itself. An item under 300 words logs a warning.
- **Risks that split** (for What changed): Alibaba 89, Infosys 61, Spotify 57, TSMC 25, Sony 20, Toyota 16, SAP 13; Novo Nordisk 1 and AstraZeneca 0, because their risk titles aren't bold or italic.
- **10-Ks unchanged:** all 33 stored 10-Ks give identical sections and passages before and after.
- **Not on the website yet:** 20-F text can't be downloaded there until step 4, which also has to pass the form to What changed (`risks/supabase-deps.ts`) and use the 20-F labels.
- **Alternatives:** one set of rules for both forms (each fix for one could break the other); new item codes such as "3D" in the database (a migration, and every search filter would need both); reading the attached annual report exhibits (no fixed structure, and very large).

## 2026-12-21: 20-F text on the website (phase 3, step 4)
- **Decision:** the Text tab works for 20-F filers as for 10-K filers: pick years, download, Ask the filings, What changed. 40-F filers keep their numbers and a message, because a 40-F's text is in separate attached documents.
- **Labels follow the form** (`filings/forms.ts`): "20-F", Item 3.D and so on in Ask, its sources, the side panel, What changed and the prompts to Claude. A company that changed form gets "annual report". The form is looked up from the filing when an answer is shown, so stored answers get it too, with no migration. The prompts for 10-K filers are word for word what they were. The panel's own buttons now say "report", since it holds both forms.
- **A report that can't be searched** (`ingest/unreadable.ts`) gets the filing status "failed", which the table already allowed and nothing used:
  - over the 50 MB storage limit (HSBC, 57 MB): never stored, never downloaded again;
  - none of the standard sections (Shell; also ASML, Diageo, BHP): stored, so it opens in the side panel, but it doesn't count as a downloaded year.
  - The page says which year and why, and doesn't offer it again. A download of several years stops there, because the company's other years are probably laid out the same way; the visitor can still try them. `npm run ingest` splits the stored ones again, so a better parser can rescue them.
- **Embeddings are saved 16 at a time, not 8.** Alibaba's first report took 47 s of the route's 60 s; its second, after the change, took 16 s. Measured on 96 saves: 2.5 s at 8, 1.6 s at 16, 2.3 s at 32.
- **At most 120 summaries a comparison, not 80.** Alibaba's needed 94, so 14 were left for a second run. The cost range shown now tops out at 94 summaries (about $0.023 a pair) instead of 32.
- **Live results:**
  - TSMC, two years and the comparison: 57 s (55 estimated), 16 summaries for $0.0046.
  - Alibaba's comparison: 94 summaries for $0.024.
  - Shell, HSBC and Royal Bank of Canada (40-F) show their messages.
  - One of six questions, worded loosely, got an answer from Haiku with no citations, which Ask marks "not answered" by design.
- **Alternatives:** a new column for the reason (a migration, when the stored path already tells the two apart); hiding unreadable years without a word (looks like a bug); trying every picked year even after one fails (up to five large downloads for nothing).

## 2026-12-21: foreign company checks before the deploy (phase 3, step 5)
- **What was checked:** 22 foreign companies' numbers, among them IFRS and US GAAP filers, banks (HSBC, Royal Bank, TD, MUFG), insurers (Manulife, Sun Life, Aegon), 40-F filers and one with no revenue yet (NervGen). For 9 companies, every key figure of the newest year was matched to the row it is printed on in the 20-F. Novo Nordisk's couldn't be: its statements are in an exhibit. 40-F figures were checked by eye and by assets = liabilities + equity, not against the printed report.
- **Wrong and fixed:**
  - **Manulife's revenue** showed C$8.1B, only its fee income (net margin 69%). Under IFRS, a revenue figure smaller than the company's insurance revenue is now left out, so revenue, its growth and net margin are blank. Sun Life's total still counts.
  - **Currency in Ask the filings:** PDD, and TSMC with one year chosen, have as many US dollar conversions as home currency amounts in those years, and a tie went to dollars. Each year is converted at its own rate, so growth would have been wrong too. A tie now goes to the other currency. Company pages read more years and were right already.
  - **Alibaba's year end** showed "unknown", because the SEC leaves it empty (NetEase too); it now comes from the newest report's period.
- **Blank on purpose:** free cash flow for Alibaba, PDD, Toyota, Infosys and Shell, and long-term debt for Alibaba, PDD, TSMC and Infosys. The standard tags are missing or cover only part of the total.
- **Alternatives:** adding up an insurer's revenue parts (each insurer splits them differently); reading companies' own tags (one rule per company); converting everything to dollars (needs exchange rates, and hides the company's real growth).

## 2026-12-22: Report panel fixes (user's requests)
- **The book button belongs to the company page.** It shows only on a company's page and opens only that company's report: the one last read if it was the last report open in this browser, else its latest. Moving to another company or the landing page closes the panel and lets go of its report. This replaces "the book opens the last 10-K read, on every page" (2026-12-02), which opened the previous company's report.
- **Scrolling over the panel never moves the page behind it.** It did over the panel's header, at the report's top and bottom, and while a report was still loading (it can't scroll yet). The header and a loading report now pass the wheel to the report, and a report at its end just stops (`overscroll-behavior`).
- **20-Fs wrap to the panel's width** (`src/lib/web/reflow.ts`). Two layouts didn't: text in a block as wide as the paper (TSMC 2024, Sony, Toyota, BHP), now narrowed by a style rule; and every printed line pinned to a spot on the page (TSMC 2025, ASML, Diageo), where the lines are unpinned and joined back into paragraphs by their spacing (`paragraphStarts`, tested). The text itself isn't changed, so highlighting works as before. Images shrink to fit in every report.
- **Checked:** at a 464 px wide panel, no running text cut off in 9 stored reports and 10 sample 20-Fs, except one line in BHP and two long links in Infosys. Wide tables still scroll sideways, as in 10-Ks. Centered headings in pinned reports become left-aligned.
- **Alternatives:** shrinking the page to fit (text at about half size); rewriting the stored report (it should stay as filed).

## 2026-12-23: Zoom buttons in the report panel (user's request)
- **Decision:** − and + in the panel's header change the report's text size in steps from 70% to 200%; clicking the percentage goes back to 100%. The size is remembered in this browser and applies to every report.
- **How:** CSS `zoom` on the report inside the frame, which lays it out again, so text still wraps to the panel. The passage at the top of the panel stays there. The steps are in `panel-zoom.ts` (tested).
- **Checked:** Walmart's 10-K and TSMC's 20-F: no text cut off up to 150% in a 464 px wide panel. At 200%, 5 of Walmart's 1,000 text pieces are, and wide tables scroll sideways sooner. A risk's highlight still lands at 150%.
- **Alternatives:** scaling the frame with `transform` (text wouldn't wrap); changing only font sizes (reports set them on every piece of text); the browser's own zoom (enlarges the whole page).

## 2026-12-23: Company introductions (user's request)
- **Decision:** a paragraph at the top of each company's page says what the company does, how it makes money and what a casual reader would miss, in an analyst's voice. No mission statements, slogans or praise. The user chose Sonnet and the longer of two versions, after reading samples.
- **Source:** only the Business section of the newest annual report (10-K Item 1, 20-F Item 4), not what Claude remembers, so every sentence has a book button per passage it came from. Written once per report and kept (`company_intros`, new table); a newer report gets a new one, and the old one stays up until it's ready.
- **When:** the first time someone opens a company's page. The numbers show at once and the intro follows. The browser asks for it, so crawlers don't cost money.
- **No downloaded report needed:** the newest report is saved and split in memory. Its passages aren't stored or embedded, so the filing stays "downloaded", and a later text download reuses the file. Because of this, a year now counts as searchable only when it's embedded, not when its file is stored.
- **Three checks before it's shown** (`lib/intro/write.ts`):
  1. Code: every sentence has a citation.
  2. Code: no percentages, amounts or large numbers (figures come from XBRL). Years, consumer prices, small counts and names like 1688.com pass.
  3. Haiku, in a separate call, reads each sentence beside the passages it cites and reports the misleading ones.
  - The check gives a reason and then a yes or no for every sentence, and covers size words too: Costco's first intro called its Executive members a "small group", which no passage says, and the first version of the check missed it.
  - A rewrite is told to cite again and to reply with the finished paragraph only. Without that, Costco's rewrite came back uncited, and Five Below's was shown twice around a "Correction:" note. A repeated or overlong paragraph is now never shown. Tested three times each on Costco, Five Below and Western Alliance: nine clean intros, 4 to 8 cents.
  - A draft that fails goes back with the problems named, up to 3 drafts. After the last, bad sentences are dropped; if the first sentence is bad or fewer than 3 are left, no intro is shown. No new draft starts after 30 seconds, to stay inside a host's 60-second limit.
- **Why the third check:** Western Alliance's first intro cited everything and still called home loans the second largest category, when its source put commercial real estate ahead. Haiku caught that, a misleading Deere sentence and a planted mistake for $0.005 across 8 texts. Sonnet cost 12 times as much and mostly quibbled.
- **Cost:** usually 5 to 8 cents, more than the 3 to 6 estimated from the samples, because most first drafts need a rewrite. Alibaba's cost 12 with only the first 15,000 or so tokens of its section read. A rewrite reads the report from the prompt cache.
- **Limits:** off unless `INTROS_ENABLED=true`; 70 a day site-wide (about $5), 10 per visitor per hour, one at a time per company, paused at 90% of the storage space. Each new company also stores one report, about 4.5 MB on average.
- **No intro, with a line saying why:** 40-F filers, reports without readable sections (Shell), and drafts that fail the checks.
- **Known limits:** Haiku can miss things, so an imprecise phrase can still get through; the book buttons are there to check. The bigger the company's section, the more the intro leans on its first part.
- **Alternatives:** asking Claude without a report (no sources, and out of date for smaller companies); all sections of the report (several times the cost); writing all intros in advance with the Batch API (half the price, but most would never be read).

## 2026-12-26: Reworded risks show their whole text, with the changes in place

- **Decision (user's request):** opening a reworded risk's arrow in What changed shows the risk's full text, paragraph by paragraph, with removed words struck out in red and added words in green. It used to list the edits alone ("could require → have required"), which didn't say where each one was.
- **How:** the stored word diff already holds every word of both versions, but not the paragraph breaks. `redline` (src/lib/risks/diff.ts) puts them back from the two stored texts. No new data, table or AI call. Checked on all 396 stored rewordings: the marked text rebuilds both versions word for word.
- **Cost:** the page is bigger (Palantir's went from 0.7 to 1.1 MB before compression), because the text is sent with the page and opens at once.
- **Alternatives:** a few words of context around each edit (shorter, but not the whole paragraph); fetching the text on click (smaller page, but a wait and another route).
- **Changed the same day (user's request):** each reworded risk has its own switch, "Show the whole section". Off by default: the arrow opens the edits alone, as before, and the switch shows the whole text. Each risk's switch works on its own and isn't remembered after a reload. Both views come from the same data, so they can't disagree. The switch needs a little browser code (`wording-changes.tsx`); the rest of What changed is still built on the server.

## 2026-12-27: New look, and the plan to make Filer portfolio-ready (user's request)
- **Decision:** the site takes the look of the second mock-up: still black on white in Geist, but with pill-shaped search and Ask boxes, one-line header, larger text, tables with thin lines between rows, red flags above the tables, and a small trend line per row. This replaces "Keep the bare-bones look; no mockup design pass" (2026-11-24): employers will see the site, and the features are now settled.
- **Planned with it** (build plan, "Portfolio-ready"): a clearer view of which 10-Ks are in use and what adding one does; What changed with its own title, year picker and colored groups; opening a company downloads its two newest 10-Ks when it has none; one loading screen until everything is ready. The automatic download will replace the visitor picking years first (2026-12-20).
- **Trend lines** (`lib/web/trend.ts`): drawn on the server from the numbers already on the page, with no chart library. Zero is always in the picture, so a small change can't look like a big one. A year without a value breaks the line instead of being joined across. Fewer than two values: no line. Left out on phones, where the years need the room.
- **Red flags** are grouped by rule, one line per year, and the rules that were checked are listed even when none fired.
- **Company names** (`lib/web/company-name.ts`): the SEC lists many in capitals ("COSTCO WHOLESALE CORP /NEW"). They are rewritten for the screen only; the stored name is unchanged. Some capitals can't be guessed ("Astrazeneca"), and known cases go in a short list.
- **Landing page:** six companies whose intro and searchable reports are ready, instead of a list of every loaded ticker.
- **Removed:** the "Milestone…" line under each heading, and CIK, SIC, sector profile and fact counts at the top of the page. They explained the build, not the company.
- **Alternatives:** the first, darker mock-up (further from the look the user likes); a chart library (a dependency for one small line); trend lines scaled to each row's own range (makes flat figures look dramatic).

## 2026-12-27: Annual reports as year tiles (portfolio-ready, step 2)
- **Decision:** the Text tab opens with one tile per fiscal year. Black: in use, and it opens the report. Dashed: can be added. Grey: can't be read, with the reason below. Picking a dashed tile says what adding it gives Ask and What changed, how long it takes and what it costs, before anything starts. The tiles show each report's progress while it downloads.
- **Downloaded now means in use.** Ask and What changed cover every downloaded report in the latest unbroken run of years, not the latest two with a "+ Add" for the rest. This replaces the text part of 2026-12-01 and the `?textYears=` address: two kinds of "add" (show a downloaded year, download a new one) were hard to tell apart.
- **No more refused gaps:** picking a year further away also picks the years between (`lib/web/report-tiles.ts`), at most 5 at a time. The old checkboxes let people make a choice and then rejected it.
- **A report cut off by a missing year** (Western Alliance's FY2020 once FY2025 is added alone) shows as "Saved, not used".
- **Moved:** the table of sections and passages from the Numbers tab to under the tiles, since it is about the text. The line under the intro says which reports are in use on both tabs.
- **Effect on Ask:** the same number of passages is sent to Claude, now chosen from more years, so the cost doesn't change. Answers stored for the narrower years aren't reused for the wider ones.
- **Older reports are now listed on a website load.** It read only the SEC's first page of filings (2026-12-18), so Walmart and Alphabet listed 3 years, and JPMorgan, Goldman Sachs, Royal Bank and TD one, with nothing to add. It now reads up to 3 older pages, 3 more free requests and about a second. A bank has dozens of pages (JPMorgan 58), so the ones covering last year's filing date, and the years before it, go first (`likelyAnnualReportPages`): JPMorgan 1 → 4 years, Goldman 1 → 3, Walmart 3 → 9. An older page that fails is skipped with a warning. Companies already loaded get theirs at their next weekly refresh.
- **Checked live:** Palantir's FY2022 added from its tile in 43 seconds. The comparison cost $0.014, inside the range shown but three times the typical figure: Palantir's needed 46 summaries, against 18 usually.
- **Alternatives:** hiding a downloaded year from Ask (one more state to explain, and little use so far); tiles above both tabs (the Numbers tab doesn't use the downloads).

## 2026-12-27: Risk factor changes, one pair of years at a time (portfolio-ready, step 3)
- **Decision:** "What changed" is now "Changes made to Item 1A, Risk Factors", or Item 3.D for a 20-F, the number a reader finds in that document. Buttons at the top choose the two years when more than one pair is in use. New, Removed and Reworded are separate groups in green, red and blue, each with a sign, a count and a line saying what it means. The counts also filter.
- **Back-to-back years only.** Each pair is one stored comparison, so switching is free. Any two years would need a new comparison by Claude for every combination.
- **One pair per page load:** the page loads only the chosen pair's text and just checks that the others exist. Before, it sent every pair at once, which grew with each report added.
- **The pair is in the address** (`?changes=2024`, the newer year), so a link opens the same comparison and Back works. The newest pair is the default and is left out.
- **Color is never the only signal:** the sign and the word are always there, for color-blind readers and for printing.
- **With one report in use** there is no section; the year tiles say to add a second year.
- **Alternatives:** two free year menus (would allow pairs with no comparison); switching in the browser with every pair already loaded (instant, but a heavier page for everyone); showing only the groups with something in them (a 0 is information: nothing new was added).

## 2026-12-27: A company opens when everything is ready (portfolio-ready, step 4)
- **Decision:** opening a company uses every downloaded annual report. With none, Filer downloads the two newest, compares them and writes the intro, and the page opens only when all of it is ready. This replaces "numbers first, the rest on request" (2026-12-18, 2026-12-20) and the intro that appeared later (2026-12-23).
- **One rule for what is missing** (`lib/prepare/plan.ts`): the page uses it to decide whether to wait, and the browser's loader reads it from `GET /api/companies/[ticker]/plan`.
- **Order** (`lib/prepare/prepare.ts`): numbers, then the newest report, then the intro beside the second report and the comparison. The intro reads the saved report, so nothing is downloaded twice, and running side by side saves about 15 seconds.
- **One small request per part**, sent by the browser, not one long request: hosting limits how long a request may run, each part keeps its own limit, and a finished part is stored. Closing the tab loses at most the part in progress.
- **When a part fails** (a limit reached, full storage, Claude unavailable) the page opens with the rest and says what is missing. Only the numbers are required.
- **Reports that can't be read:** Filer tries the one before, and gives up on a company after two unreadable reports, since they share a layout.
- **A load that stopped after the newest report** is finished on the next visit. An older single report (Western Alliance's FY2020) is used as it is.
- **Not waited for:** a weekly numbers refresh, and a new intro while an older one is up. Both still happen in the background.
- **Cost:** a visit to a company without reports now costs 6 to 9 cents instead of only the intro. The limits are unchanged: 20 downloads a day for the site (10 new companies) and 10 an hour per visitor (5 new companies).
- **Checked live:** Lululemon, never loaded: 60 seconds, $0.065. Nike, numbers only: reloaded halfway, it continued with only the comparison left.
- **Alternatives:** a job queue on a server (the load would survive a closed tab, but it needs a worker service to run and pay for); one request that does everything (over the hosting limit); opening with the numbers and filling in the rest (what it was: the page kept changing while being read).

## 2026-12-27: The loading screen (portfolio-ready, step 5)
- **Decision:** while a company loads, its page shows a progress bar at the top, a rolling three-dimensional book, the parts done so far, and five companies that are ready to open. The load goes on when the visitor opens one of those; a strip at the top of every page then shows its progress, and says when it is ready.
- **How it goes on:** loads are kept outside the pages, in the browser tab (`lib/prepare/jobs.ts`), and the strip lives in the root layout (`load-bar.tsx`). Closing the tab stops the load after the part in progress; finished parts are stored, and the next visit continues.
- **The percentage is an estimate** (`lib/prepare/progress.ts`): each part counts for its usual time, measured on earlier website loads, and a running part slows down as it fills, so the bar never goes back and never says 100% early. Parts that were there already don't count.
- **The book** (`rolling-book.tsx`, `lib/web/book-roll.ts`) is six flat faces placed in space with CSS. The motion is worked out in advance, turning on the corner that touches the ground, so the browser plays it without JavaScript. It stands still for people who ask their device for less motion.
- **"Ready" now includes the comparisons** on the home page and here. NVIDIA was offered as ready while its two reports had never been compared, so opening it led to a second wait.
- **Fixed:** the report panel read the page address in a way Next.js doesn't allow in a production build (the "1 Issue" notice). It now does so in its own small component. `next build` passes.
- **Alternatives:** a 3D library such as three.js (about 150 KB for one small book); a video or GIF (blurry, and can't stop for less motion); a server that reports real progress (each part is one request with no halfway point to report); a list of all loads on its own page (rarely more than one).

## 2026-12-27: Full check before going public (portfolio-ready, step 6)
- **How:** the production build ran next to the development site with every limit set to 1, with storage counted as full, and with loading switched off, so each refusal was a real one and cost nothing.
- **Checked:** all 48 stored companies open without errors; Ulta Beauty (new, US) loaded in 54 seconds while another company was on screen; Novartis (new, foreign) in 78 seconds; Shell (unreadable reports), Royal Bank of Canada (40-F), SPY (a fund) and an unknown ticker each explain themselves; every limit gives its message; ten pages at phone width don't scroll sideways.
- **Decision: "storage nearly full" now also stops new companies.** It only stopped annual reports and introductions, so a full database would still have taken in new companies' numbers. Old numbers are still refreshed, because that replaces rows. One shared check: `lib/space.ts`.
- **Decision: an own "not found" page** with the search box, instead of the framework's bare 404 with a report button that had nothing to open.
- **Fixed:** the hourly limit said "20-F downloads" though it counts every company's reports; it now says "annual reports".
- **Alternatives:** testing limits by really reaching them (slow and paid); refusing refreshes too when full (visitors would see old numbers for no gain).

## 2026-12-28: One loading animation: the site's own book icon
- **Decision (the user's choice from four demos):** the book icon rolls over on the spot, everywhere something loads. This replaces the three-dimensional book of 2026-12-27, the small spinning circles and the plain "Loading…" texts.
- **Sizes match the icons already there:** 22px above the progress bar (the book button), 14px beside a few words (the source books), same line thickness.
- **The bar** is on the loading screen itself, black on light grey, without an outline and without a percentage; the strip on other pages shows its bar without a percentage too. The extra bar at the very top of the loading screen is gone. Screen readers still get the number.
- **No bar in short waits** (asking, comparing, opening a report): Filer can't measure those, so a bar would be made up.
- **How:** `components/loading-book.tsx`; the motion is worked out in `lib/web/book-tumble.ts` as CSS keyframes in % of the icon, so one animation fits both sizes. A test proves the book never sinks into or leaves the ground. Still for people who ask for less motion.
- **Alternatives:** rolling along the bar, riding the progress, a smooth spin (demos 2 to 4); a 32px book.

## 2026-12-28: No search box while another company loads
- **Decision (the user's):** on a company's page, the search box is put away while a different company loads, and comes back when that load is ready or fails. The "Filer" name still leads to the home page, whose search box stays.
- **Alternatives:** hiding it on the home page too (that page would have nothing left but its links); disabling it (still there, but doesn't work).

## 2026-12-28: Round + and − on the Key financials line
- **Decision (the user's design):** the buttons that add or remove a year are a plus and a minus in a circle, right after the "Key financials" title. At the right end of that line the floating book button covered them while scrolling. They were square and sat above the red flags. The range (FY2023–FY2025) is gone, because the table's own headings say it; "3 of 10 years" stays. With one year available there is nothing to add or remove, so they aren't shown.
- **They still change** the Ratios table and the red flags too, as before.

## 2026-12-28: The red flags box keeps its size
- **Decision (the user's):** adding years to the tables no longer makes the red flags box grow. It shows the flags of the latest 3 years; flags from added years wait behind "+ Two more red flags in earlier years" at the bottom. The line keeps its place while empty, so nothing below moves. Unfolded flags stay, and years added after that fold again (`lib/web/flag-fold.ts`).
- **The rules checked** moved to a drop-down at the top right, which opens over the page instead of pushing it down.
- **When none fired** it names the years ("No red flags in FY2023–FY2025"), so it stays true while flags from earlier years are folded.
- **Alternatives:** a box that scrolls inside (hides flags without saying so); only a count, never the flags of the latest years (the most important ones would need a click).

## 2026-12-28: Changes from the Claude Design copy
- **Decision (the user's, from comments on the design copy):** the round + and − are at the right end of the "Key financials" line, centered under "3 of 10 years". This replaces their place beside the title, chosen earlier the same day. The floating book button stays put and can pass over them while scrolling; the user prefers that to moving it.
- **Removed:** the gray lines under the intro ("Written by AI (Claude)…" and "10-Ks in use… Fiscal year ends… Numbers updated…"). The weekly check for newer numbers still runs, without its "checking" text.

## 2026-12-28: A calmer loading screen, from the Claude Design copy
- **Decision (the user's, from comments on the design copy):** the loading screen shows only the company's name, the book, a wider bar (640px, was 260px) and the companies that are ready, now under "Available during download". All of it is centered, with the bar just above the middle of the window.
- **Removed:** the sentence about the first load taking a minute or two, and the checklist of parts. Parts that fail are still named once the page opens, and screen readers still get the bar's percentage.
- **Position:** worked out from the window's height, so it holds on any screen; on short windows it stops 24px below the search box. A load that is refused uses the same place for its message.
- **Alternatives:** a table of ready companies instead of bubbles (tried on the copy and dropped); a fixed distance from the top, as on the copy (off-center on other screen heights).

## 2026-12-29: A shorter Text tab, from the Claude Design copy
- **Decision (the user's, from comments on the design copy):** the counts and headings of the risk changes read "2 New", "0 Removed", "20 Reworded", without the +, − and ≈ signs. The word still names each group, so nothing depends on color alone. The text above the year tiles now says what adding a year does; it is left out when there is no year left to add.
- **Removed:** the "Claude cost" row when adding a year, "What Filer found in each report", the line under the question box, the "22 risks changed…" sentence, the word "Compare", and the line under each group's heading. When nothing changed at all, one sentence still says so, because three zeros could look like an error.
- **Cost shown to visitors:** this replaces most of the choice of 2026-12-20. The line under the risk changes names the AI model but no longer what it cost (the user's choice, later the same day). Costs are still recorded in the database, and the estimate stays where a comparison is missing.
- **Less to load:** the page no longer counts every report's passages or reads its list of sections, since nothing shows them.

## 2026-12-29: A note explaining the book icon
- **Decision (the user's):** one small gray line under the intro shows the icon and says that clicking a book opens the source in the report. It is left out for companies with no report to open (funds, 40-F filers).
- **Alternatives:** the hover text alone, already there (not seen on a phone, or by someone who never points at a book); a note beside every section with books (repeats itself).

- **Changed the same day (the user's):** the note now reads "Click (icon) to see text", and sits at the top of the risk changes, beside the books it is about, instead of under the intro.

## 2026-12-29: Yearly change between the years in Key financials
- **Decision (the user's):** between two years, each key financial shows its percent change with a green up arrow or a red down arrow. The color means direction only, not good or bad (rising costs are green too).
- **Behind a switch (the user's):** "Show percent change" above the table, off by default, so the page opens with the plain figures.
- **Same rules as the ratios** (`src/lib/web/year-change.ts`): per-share figures are adjusted for stock splits, and nothing is shown across a change of accounting standard, between IFRS tags that may not be comparable, or when the year before was missing, zero or negative.
- **On a phone** the change sits under the figure, because a column between the years doesn't fit.
- **Alternatives:** dividing the two figures on screen (wrong across a split: NVIDIA's FY2020 earnings per share would read -83% instead of -32%); changes in the Ratios table too (a percent change of a percentage is easy to misread).

## 2026-12-29: Very long risks are compared by sentence first
- **Problem (found by the user):** a risk whose two versions make more than 6 million word pairs counted as fully rewritten (2026-11-25). NVIDIA's regulation risk, about 4,000 words a year, showed all of its text struck out and written again, although some 2,900 words had not changed.
- **Decision:** above that limit, sentences found in both years are matched first and only the text between them is compared word by word. Memory stays bounded, and text both years share is found at any length.
- **Checked on all 787 stored rewordings:** 786 come out exactly as before. NVIDIA's was the only one over the limit; its stored comparison and word counts were corrected (+1131 / −1063 words, was +3654 / −3586). Its AI summary was kept.
- **Not covered:** a sentence that moves to another place in the same risk still shows as removed there and added here. This happens in 33 of the 787, mostly with one or two sentences.
- **Alternatives:** only raising the limit (more memory, and a longer risk would fail the same way).

## 2026-12-29: An "i" that explains a section
- **Decision (the user's):** a small "i" follows the titles "Ask the filings" and "Changes made to Item 1A". Clicking it opens a black bubble that explains the section, joined to the "i" by a line. Any click closes it, and it never opens by itself.
- **Tried and removed the same day:** a bubble on the home page that opened on the first visit and then faded into an "i". The user prefers the home page without explaining text: only the name, the search bar and the loaded companies.
- **Alternatives:** a permanent sentence under each title (always there, also for people who know the site).

## 2026-12-29: Clicking the home page's search bar lists companies
- **Decision (the user's):** a click on the empty search bar on the home page opens the list, before anything is typed.
- **What it lists (the user's):** loaded and not yet loaded companies mixed, not the loaded ones first, in a list that scrolls. The 40 well-known names and their order are fixed in `src/lib/web/starters.ts` (first tried: six ready companies only). Those not loaded say so, as in the typed results; opening one starts a paid load, within the daily limits.
- **How:** the page asks for the list once when it opens (`/api/companies/starters`). If that fails, the bar works as before.
- **Alternatives:** all 10,000 SEC tickers (mostly unknown names, and far to scroll); a new random order each visit (a company is never where it was last time).

## 2026-12-29: A load that goes silent is retried, and a cut-off one starts again
- **What happened:** Tesla's first load saved its name and list of reports, then the request that saves its numbers to Supabase got no answer. It failed after five minutes. The space was fine (database about 39% full, files about 37%). Afterwards the company counted as loaded, so its numbers would never have been fetched.
- **Decision:** requests to the database give up after 30 seconds (files: a minute) and are sent again up to twice, but only when a second copy does no harm; a plain insert is never repeated (`src/lib/db-fetch.ts`). Requests to the SEC give up after a minute and use the retries they already had. A company without numbers whose last load didn't finish is loaded again like a new one, within the same limits.
- **Alternatives:** saving the company's row last (the reports and numbers point to it, so it has to come first); clearing half-loaded companies by hand.

## 2026-12-29: Time left and Cancel while a company loads
- **Decision (the user's):** the loading screen, and the strip on other pages, show an estimated time left and a Cancel button.
- **The estimate:** the usual time of each part (medians of website loads: numbers 10 s, a report 23 s, the intro 23 s, the comparison 14 s), counting parts that run side by side once. In steps of ten seconds, because it is a guess; a part that takes three times as long as usual says "Taking longer than usual" instead.
- **What Cancel does:** the browser asks for no further part. The part the server is doing already is finished and saved, so "Continue download" (or opening the company again) goes on from there. It can't take back a part that has started, or its cost.
- **Alternatives:** stopping the server halfway through a part (leaves half-saved data, and an AI call is paid for anyway); deleting what was loaded (it would be downloaded twice).

## 2026-12-30: Each risk change says New, Removed or Reworded
- **Decision (the user's):** the word stands in its color at the start of each change, instead of a colored line on its left and a heading like "4 New" above each group. The order stays: new, removed, reworded, most material first, with a thin gray line between changes. The three count buttons on top stay, as the filter.
- **Why:** while scrolling, each change says what it is by itself, without the reader looking back up to a heading.

## 2026-12-30: One gray box for the report's own words in risk changes
- **Decision (the user's):** the list of wording changes and "Show the full text" (new and removed risks) stand in the same gray box as the whole section. One component draws it (`src/components/report-text.tsx`), so they can't drift apart.
- **Why:** gray always means "the report's words"; the summary above, on white, is Claude's.

## 2026-12-30: Two helper sentences removed
- **Removed (the user's decision):** "Pick a year marked + Add to see what it gives you…" under the report years, and "Summaries and materiality ratings are by AI (…)" under the risk changes. The page no longer reads each comparison's model and cost; both stay stored in the database.
- **To know:** the risk summaries and materiality ratings are still written by Claude, and the page doesn't say so anymore.

## 2026-12-30: More space beside the page when the report panel is open
- **What happened:** with the panel open, the page's text stood 16px from the left edge of the window.
- **Decision:** the space beside the page goes by the room the page has, not the window: 16px on phones, growing to 48px (`page-column` in `globals.css`, also used by the loading strip). The content stays 992px wide at most, so nothing moves on a wide screen with the panel closed.
- **To know:** the dev server's build cache kept serving the old stylesheet after `globals.css` changed. Saving `globals.css` once more usually fixes that (it happens when other files change at the same moment); if not, stop the server and delete `.next/dev/cache/turbopack` (generated files only).

## 2026-12-30: Company pages drawn 20% larger
- **Decision (the user's):** the content of a company's page is 20% larger, which fills the gap that was left between it and the open report panel.
- **How:** `zoom` on the page's column (`page-column` in `globals.css`), so text, icons and spacing grow together. Only where the page has at least 800px of room; phones and narrow windows keep the old size, where larger text would crowd the tables. The same with the panel open or closed, so the text doesn't change size when a book is clicked (except in windows where opening the panel leaves less than 800px).
- **Also:** the right side keeps 76px free, so the round book button no longer covers text there.
- **Alternatives:** larger only while the panel is open (the text would jump each time); a larger base font size (would also enlarge the panel's own controls and miss sizes given in pixels).

## 2026-12-30: Company pages 8% larger instead of 20%
- **Decision (the user's):** 20% was too large, so 10% off that (1.2 × 0.9 = 1.08). The space beside the report panel was right, so it stays: the text column may be that much wider (`text-column` in `globals.css`) and lines hold a few more words.

## 2026-12-30: Wider margins while the report panel is closed
- **Decision (the user's):** with the panel closed, the space on both sides of a company's page is 25% larger. With it open nothing changes, since that spacing was right. Phones and narrow windows (under 800px) keep theirs.
- **How:** the panel marks the page while it is open (`data-panel-open` on the body); `page-column` in `globals.css` goes by that. The content never gets narrower than 62rem for it, so on very wide screens (from about 2,000px) the margins grow by less.

## 2026-12-30: Percent changes shown from the start
- **Decision (the user's):** "Show percent change" above Key financials is on when a page opens (it was off since it was added). The switch still hides them.
- **On phones:** the label column is 16px narrower. It cut off the edge of the newest year in some tables, with the switch on or off.

## 2026-12-30: How many reworded risks are of high materiality
- **Decision (the user's):** the "Reworded" box says under its count how many of those are rated high materiality, in small text. Reworded is the longest list, so this tells a reader how much of it matters. Left out when there are none. The ratings are the stored ones (Claude Haiku), so it costs nothing.

## 2026-12-30: Red flags after Key financials
- **Decision (the user's):** the Numbers tab opens with Key financials; the red flags box comes after that table (it was above it).
- **Why there:** it sits before Ratios, so it isn't lost under the longest table, and a reader has just seen the figures the flags are about.
- **Alternative:** at the end of the tab, after Ratios (easy to miss).

## 2026-12-30: Long lists of table notes are folded
- **Decision (the user's):** under Key financials and Ratios, only the first three numbered notes show; a drop-down button ("Show all 26 notes") opens the rest. With three or fewer there is no button.

## 2026-12-30: No rows of dashes in Key financials
- **Decision (the user's):** a figure the company didn't report in any available year has no row. An "i" after the Key financials title names those figures instead. No "i" when nothing is missing.
- **All available years count, not only those on screen:** a row with a figure in an older year stays, so rows don't come and go as years are added, and its trend line still says something.
- **Alternative:** the same for Ratios. Left as it is: an "n/a" there has a numbered note with its reason.

## 2026-12-30: No note about banks' ratios, and no red flags box for them
- **Decision (the user's):** the note above a bank's, lender's or insurer's numbers ("... get only the ratios that mean the same for them ...") is gone. The one for REITs stays.
- **Follows from it:** these companies have no red-flag rules yet, and the note was what said so. Without it, the box's "No red flags in FY2023–FY2025" would read as a clean result, so the box is left out when there are no rules.

## 2026-12-30: Checks before the deploy (step 1)
- **The production build works** (`npm run build`).
- **Reports are streamed.** Vercel refuses a function's response over 4.5 MB unless it is streamed. 26 of the 75 stored reports are larger (Deutsche Bank's is 41 MB), so `/api/filing` now sends the report in 256 KB pieces.
  - *Alternative:* a temporary Supabase link straight to the file. Less traffic through Vercel, but the page couldn't highlight a passage in a file from another site, and the `<base>` for images couldn't be added.
- **Time limits for loads:** numbers and intro 120 s, a report's text and a risk comparison 180 s. It was 60 s (none for numbers), and some past loads took up to 84 s. Each equals the time after which a load counts as cut off, so a slow one can't run twice. Vercel's free plan allows 300 s.
- **Checked on the production build:** pages answer in under 2 s, a 12 MB report opens with its passage highlighted, and none of the secret values are in the files sent to browsers. The streaming itself can only be proven on Vercel (step 4: open a Deutsche Bank report).

## 2026-12-31: The site is live
- **Decision (the user's):** published on Vercel's free Hobby plan at https://filing-analyst.vercel.app, from the `main` branch. Every push to `main` now updates the live site.
- **Order:** first with loading, report downloads and introductions switched off; switched on after the checks, by changing the three settings in Vercel and redeploying.
- **Checked live:** Deutsche Bank's 41 MB report arrives whole in about 3 s, so streaming gets past the 4.5 MB limit; pages finish in 1 to 3 s; a question was answered in about 6 s with 0 unverified figures; Apple loaded in full in under a minute.
- **Still on Supabase's free plan,** which pauses a project after about a week of low activity. To upgrade before sending the link to employers.
- **README rewritten** for what the site does now (it still described a retail-only first version), and `architecture.md` corrected to the real folders and to loading from the site.

## 2027-01-01: Visitors are counted with Vercel Web Analytics
- **Decision (the user's, who also made the change):** `@vercel/analytics` is a new dependency, with `<Analytics />` in `src/app/layout.tsx` so every page is counted.
- **Why:** to see whether anyone opens the site, and which companies they look at. It is free at this size, uses no cookies and does not show who a visitor is.
- **Checked live:** opening Walmart's page loads the script and sends one page view, which Vercel accepts.
- **Alternatives:** Google Analytics (sets cookies, and more than is needed here); counting visits in our own database (more code, and uses up its free space).
