# Build plan

About 8 weeks at 15–25 hours a week. That's an estimate: parsing (milestone 2) is the most likely place to run long. Every milestone ends with something working and committed.

## Milestone 0: setup (week 1)
- [x] Create the public GitHub repo and push these starter files
- [x] Scaffold Next.js with TypeScript (strict), ESLint and Vitest
- [x] Create the second Supabase project; enable pgvector; create the `raw-filings` bucket
- [x] Add `.env.local` from `.env.example`; set a monthly spend limit in the Claude Console
- [x] GitHub Actions workflow that runs lint and tests on every push
- [x] Short TypeScript primer for me: types, interfaces, async/await, modules
- **Done when:** `npm test` passes locally and in CI, and the app runs at localhost.

## Milestone 1: the numbers pipeline (weeks 1–2)
- [x] Choose the test set (see below) and record it in `docs/decisions.md`
- [x] SEC client: User-Agent, rate limiter (≤8 req/s), retries, tests
- [x] Migrations for `companies`, `filings`, `financial_facts`, `ratios`, `red_flags`, `ingestion_runs`
- [x] Submissions → `companies` and `filings`
- [x] Company facts → `financial_facts`, with deduplication verified on real data
- [x] Retail sector profile: metrics, formulas, XBRL tag fallbacks
- [x] Ratio engine with "not applicable" handling, plus tests
  - [x] Stock-split adjustment for per-share and share-count values (Walmart 3-for-1 in 2024, Kroger 2-for-1 in 2015; see decisions 2026-11-24)
- [x] Red-flag rules with thresholds documented, plus tests
- [x] `npm run ingest -- --ticker <TICKER> --from <YEAR> --to <YEAR>` ties it together and logs to `ingestion_runs` (all XBRL years are stored; the window limits which 10-Ks are loaded)
- **Done when:** all test-set companies load, the crash-test company runs without errors, and ratios match a manual spot check for one retailer.
- **Showable:** a tested tool that pulls any company's financials and calculates its ratios.
- **Milestone 1 completed 2026-11-24:** all 7 companies load with `npm run ingest:test-set` (21 SEC requests); Adobe runs without errors; Target fiscal 2024 ratios match an independent SQL calculation and the 10-K.

## Milestone 2: filing text (weeks 3–4)
- [x] Download 10-Ks to Storage, skipping files already saved
- [x] Save a few real filings as test fixtures
- [x] Section parser: find Items 1, 1A, 7, 7A, 8; skip the table of contents
- [x] Chunker: passages of a few hundred tokens with page and section metadata
- [x] Migrations for `sections` and `chunks`
- [x] Parser tests for every test-set company
- [x] Coverage report: share of filings where all key sections were found
- **Done when:** coverage is 100% for the retail test set, or each failure is explained.
- **Milestone 2 completed 2026-11-24:** `npm run coverage` shows all five sections in 21 of 21 parsed 10-Ks (fiscal 2023–2025, all seven companies, crash test included): 105 sections, 4,874 passages.

## Milestone 2.5: bare-bones frontend (added 2026-11-24)
Unstyled on purpose: shows which features exist and which numbers clutter or are missing, before design work. See decisions 2026-11-24.
- [x] Landing page: "Filer", company search (preloaded companies only), year-range slider over downloaded years with no gaps (slider removed 2026-12-01)
- [x] Results page: company details, key financials, ratios with notes and "not applicable" reasons, red flags with evidence, filings and sections, placeholders for Ask and What changed
- **Done when:** searching any test-set company shows its stored data for the chosen years.
- **Milestone 2.5 completed 2026-11-24:** checked in the browser for Walmart, Kroger (missing inventory, notes) and Adobe (crash test); unknown tickers show a 404.

## Milestone 3: search and Q&A (week 5)
- [x] Voyage embeddings for all chunks, in batches (4,874 passages in 21 filings; decisions 2026-11-24)
- [x] Hybrid search as a Postgres function (vector + full-text), filtered by company (`search_chunks`; try it with `npm run search`)
- [x] Q&A function: Claude with citations over the top passages (`answerQuestion`; try it with `npm run ask`)
- [x] Number check against `financial_facts` (`checkFigures`; shown by `npm run ask`)
- [x] `answers` table and logging (private; `npm run ask` saves every answer)
- [x] API route `/api/ask` (validation, per-visitor and daily limits, reuse of identical answers)
- **Done when:** 10 hand-written questions return correct, cited answers.
- **Milestone 3 completed 2026-11-24:** `npm run check:questions` gives 10 of 10 correct, cited answers on Sonnet (report in `docs/checks/milestone-3-questions.md`), after fixing running headers in the parser and four retrieval issues the check exposed (see decisions).

## Milestone 4: frontend (week 6)
Bare-bones look kept on purpose (decisions 2026-11-24): the milestone 2.5 pages are the design.
- [x] Company search and year-range picker (built in milestone 2.5)
- [x] Overview: key metrics, ratios with notes, red flags, filings (built in milestone 2.5; no separate styling pass)
- [x] Ask: question box, answer with a book icon on each citation that opens the cited 10-K section in a collapsible right-side panel, scrolled to and highlighting the passage (decisions 2026-11-24; checked on desktop and phone width)
- [x] What changed: placeholder until milestone 5 fills it
- [x] Layout works on a phone (checked at 375 px: no sideways page scroll; the filings and XBRL-facts tables scroll inside their own box)
- ~~Design pass from the mockup~~ dropped 2026-11-24 (the user prefers the bare-bones look)
- **Done when:** the three screens work with real data in the bare-bones layout, and every page is usable at phone width.
- **Milestone 4 completed 2026-11-24:** search and year picker, Overview, Ask with the citation side panel, and the What changed placeholder all work with real data; checked on desktop and at phone width.

## Milestone 5: risk changes and evals (week 7)
- [x] Risk Factors comparison with Claude (Batch API) → `risk_changes` (`npm run risks`: 14 year pairs, 347 rows, 260 Haiku summaries)
- [x] What changed screen
- [x] Eval set: 50–100 questions, many generated from XBRL, some the filing can't answer (58 cases, `eval/qa/cases.md`, approved 2026-11-25)
- [x] `npm run eval`: scores number accuracy, citation support and admitting unknowns; writes results files and a report under `.claude/hillclimb/qa/` (the planned `eval_results` table was dropped, decisions 2026-11-25)
- [x] Compare Haiku and Sonnet scores (Sonnet 79.3%, Haiku 75.9%: within the noise; Haiku 15× cheaper)
- **Done when:** eval scores are recorded and in the README.
- **Milestone 5 completed 2026-11-25:** What changed live for all seven companies (14 year pairs); eval on 58 questions: Sonnet 79.3%, Haiku 75.9%, recorded in the README.

## Milestone 6: ship (week 8)
- [x] View a citation in the full 10-K (2026-11-30): a button in the Ask side panel shows the original filing from storage inside the panel, with the cited passage highlighted
- [x] Source panel makes room for itself and can be resized by dragging its edge (2026-11-30)
- [x] The full 10-K opens instantly (2026-12-02): loaded in the background when a source opens, kept loaded while hidden, one browser copy per filing
- [x] The source panel shows only the full 10-K (2026-12-02): the parsed-section view, "Back to the section" and the sec.gov link were removed; finding the passage went from about 3 s to about 30 ms
- [x] Site-wide 10-K panel (2026-12-02): a book button on every page opens the last 10-K read (else the company's latest), a year picker switches 10-Ks, the spot is remembered across reloads; the filings table opens 10-Ks in the panel
- [x] Motion (2026-12-02): the panel slides in and out, and a citation in the open 10-K scrolls there quickly instead of jumping
- [x] A book button on each risk factor in What changed opens it, highlighted, in the 10-K panel (2026-12-02)
- [x] Small book buttons toggle (2026-12-02): an open book while their passage shows; clicking again closes the panel
- [x] Report panel fixes (2026-12-22): the book button shows only on a company's page and opens only its report; the wheel over the panel never scrolls the page behind it; 20-Fs wrap to the panel's width
- [x] Zoom buttons in the report panel (2026-12-23): 70% to 200%, text still wraps, the size is remembered
- [x] Numbers and text pick their years separately (2026-12-01): no year slider; numbers show the latest 3 years with "Change Years − / +" (up to 10); text covers the latest 2 downloaded 10-Ks with "+ Add" for the next prior downloaded year
- [x] ~~What changed follows the latest selected year only~~ (noted 2026-11-27; covered by the numbers/text separation on 2026-12-01: What changed shows only pairs inside the text years, the latest pair by default): the year range keeps driving the numbers, but What changed shows one comparison, the latest selected fiscal year vs the year before (e.g. FY2025 vs FY2024), the redline professionals read; a small selector lets the reader step back to an earlier consecutive pair. Replaces today's stack of every consecutive pair in the range. A per-risk history across years was considered and left out.
- [ ] Link each Key financials figure to its 10-K table (noted 2026-11-27, not built yet): inline XBRL tags in the stored 10-K HTML mark where each reported figure sits. An ingest step finds each Key financials figure in its primary financial statement table (skipping MD&A, notes and segment breakdowns; reading the context definitions the parser drops today) and records the location; an icon next to the figure opens the side panel with that statement table and the cell highlighted. Opens in the 10-K that supplied the figure; plain text where that filing isn't downloaded. Ratios need no link: their inputs are linked.
- [ ] Add Company to Compare (noted 2026-11-27, not built yet): an "Add Company to Compare" button on a company's results page adds one other loaded company (two at most; adding another replaces it). The two companies' names appear side by side at the top and are clickable, switching between their results pages while keeping the group; a separate Compare button opens a comparison page with Key financials and Ratios side by side, one column per company (two columns), with the comparability notes (e.g. Kroger's cost of sales, 53-week years) and each company's fiscal period-end dates. Its years: only fiscal years both companies have XBRL data for, with the same − / + control. Uses only what's already built (no text: no Ask, What changed or red flags on the comparison page); only companies already loaded can be added.
- [x] Company introductions (2026-12-23): a paragraph in an analyst's voice at the top of each company's page, written by Sonnet from the newest report's Business section, checked by code and by Haiku, a source for every sentence; written on the first visit, 70 a day (`lib/intro/`, `/api/companies/[ticker]/intro`, `company_intros` migration)
- [x] Deploy to Vercel (2026-12-31): https://filing-analyst.vercel.app
- [ ] Keep the Supabase project from pausing (free plan: after about a week of low activity)
- [ ] Refresh the ticker list weekly without running it by hand
- [x] README: setup steps, architecture diagram, eval results, limitations (2026-12-31)
- [x] Screenshots (2026-12-31, in the README)
- [ ] 2-minute demo video
- [ ] Decisions log reviewed for interview prep
- **Done when:** a stranger can open the live link and use all three screens.

## Phase 1 after milestones: numbers for any company (planned 2026-12-18)
- [x] Step 1 (2026-12-18): search covers every SEC ticker (`sec_tickers`, `npm run tickers:refresh`, `/api/companies/search`); companies not loaded are marked and get a "not loaded yet" page
- [x] Step 2 (2026-12-18): generic profile for non-retail companies and a reduced financial profile for banks, lenders and insurers; tags checked and red flags calibrated on Apple, Microsoft, J&J, Exxon, Caterpillar, NextEra, JPMorgan and Adobe; Adobe moved off the retail crash test
- [x] Step 3 (2026-12-18): opening a not-loaded company's page loads its numbers (numbers-only run, profile's facts only, one load at a time per company); Apple, JPMorgan loaded from the site
- [x] Step 4 (2026-12-18): guardrails: off unless `WEB_LOADS_ENABLED=true`, 10 new companies per visitor per hour (HMAC visitor key, no IPs stored), 100 per UTC day, every load logged; checked against the real database
- [x] Step 5 (2026-12-19): freshness: numbers a week old or more are refreshed in the background when the page is visited, within the caps; the page shows when they were last updated
- [x] Step 6 (2026-12-19): edge cases: funds and 20-F/40-F filers get an explanation (nothing stored, remembered 30 days), other reporting currencies read and shown in their own currency, a one-year note, companies matched by CIK across ticker changes and reuse
- **Done when:** any SEC ticker shows real Key financials, ratios and red flags within seconds of its first visit.

## Phase 2 after milestones: text for any company (planned 2026-12-20)
- [x] Step 1 (2026-12-20): cost and wait estimate (`text-load/estimate.ts`, tested): two years ≈ $0.0045 and ≈ 55 s, five ≈ $0.018 and ≈ 2.4 min; selections with gaps are refused because the Text tab reads only the newest unbroken run
- [x] Step 2 (2026-12-20): Text tab picker (`download-10ks.tsx`): the company's 10-K years, the two most recent ticked as recommended, at most 5, live Claude cost range and wait, gaps refused; Download button waits for step 3
- [x] Step 3 (2026-12-20): server 10-K downloads, one year per request (`text-run.ts`, `web-text-load.ts`, `/api/companies/[ticker]/text-load`): off switch, selection re-checked, one per company, 10 per visitor per hour, 20 a day, paused at 90% space (`space_used()` migration); checked live on IMO
- [x] Step 4 (2026-12-20): What changed after downloads, one pair per request with normal Haiku calls (`risks/direct.ts`, `web-risk-load.ts`, `/api/companies/[ticker]/risk-load`), Compare button for missing pairs; actual cost recorded and shown via the public `comparison_costs` view; checked live on IMO ($0.0053, 24 summaries) and MSFT (0 risks found: parser case for step 6)
- [x] Step 5 (2026-12-20): Ask the filings works for new companies, in their reporting currency (XBRL passages, number check and prompt); checked end to end on Deere (never loaded before) and on Imperial Oil (CAD). Found for step 6: Item 7 incorporated by reference (DE, IMO) and wrong section cuts (MSFT)
- [x] Step 6 (2026-12-20): edge cases: stopped downloads resume (done = embedded) with "Download more 10-Ks" in the Text tab, large files resume past the Voyage cap, running page headers and run-in risk titles (MSFT), Item 7 kept elsewhere in the file (DE, IMO), an accurate one-10-K message; `npm run ingest` fixed (erasableSyntaxOnly)
- **Done when:** a visitor can open any 10-K filer's Text tab, pick years, see the estimate, and within a couple of minutes ask questions and read what changed.

## Phase 3 after milestones: foreign companies, before the deploy (planned 2026-12-21)
Scope: numbers for 20-F and 40-F filers, text for 20-F filers. 40-F text comes after the deploy.
- [x] Step 1 (2026-12-21): IFRS numbers in code (`profiles/ifrs.ts`, `standard.ts`): a second tag list for the same metrics, 20-F and 40-F facts accepted (6-K only for a full fiscal year), one accounting standard per year and one tag across compared years; tested on real Toyota and TSMC data; US companies' numbers identical before and after. Found for step 2: the SEC's facts lack IFRS reports filed since April 2026
- [x] Step 2 (2026-12-21): foreign companies load on the website: 20-F and 40-F listed with their real form, the refusal removed, the newest year read from the filing's own XBRL file when the SEC's data lacks it (`xbrl-instance.ts`), notes for IFRS, a switch of standard and a year still missing; checked live on TSMC, Toyota, Alibaba, Royal Bank, Canadian National and Shopify
- [x] Step 3 (2026-12-21): 20-F section parser (`sections-20f.ts`): Items 4, 3.D, 5, 11 and 18 stored as Business, Risk Factors, MD&A, Market Risk and Financial Statements; all five found in 9 of 13 real 20-Fs, the other 4 (Shell, ASML, Diageo, BHP) reported as missing; TSMC's fixed-layout file gets real pages and whole paragraphs; citations leave out the page when it isn't known; all 33 stored 10-Ks parse as before
- [x] Step 4 (2026-12-21): Text tab for 20-F filers: picker, download, Ask and What changed with 20-F labels; a plain message, once, for a report over 50 MB (HSBC), one that can't be split (Shell, ASML, Diageo, BHP) or a 40-F; numbers keep working either way. Checked live on TSMC, Alibaba, Shell, HSBC and Royal Bank of Canada
- [x] Step 5 (2026-12-21): checks on 22 foreign companies (IFRS and US GAAP, banks, insurers, 40-F filers) and the US ones again; key figures of 9 companies matched to the printed 20-F; fixed Manulife's revenue, the currency Ask picks for PDD and a single TSMC year, and Alibaba's year end
- **Done when:** a visitor can open a 20-F or 40-F filer and see its numbers with any missing year explained, and for a 20-F with standard headings ask questions and read what changed.

## Portfolio-ready (planned 2026-12-27)
- [x] Step 1 (2026-12-27): the new look on every page (header, landing page, tables with trend lines, red flags by rule, Ask and What changed restyled); checked at desktop and phone width on US and foreign companies
- [x] Step 2 (2026-12-27): annual reports as year tiles: in use, available to add, or unreadable, and what adding one gives, with its wait and cost; every downloaded report is now in use
- [x] Step 3 (2026-12-27): What changed: titled "Changes made to Item 1A, Risk Factors", a picker for back-to-back years, New / Removed / Reworded as separate colored groups with counts
- [x] Step 4 (2026-12-27): opening a company uses every downloaded report, or downloads the two newest when there are none; loading ends only when everything is ready, the intro included
- [x] Step 5 (2026-12-27): loading screen: progress bar at the top, a rolling three-dimensional book (not a cube), five ready companies to open meanwhile; loading goes on while the visitor looks at another company
- [x] Step 6 (2026-12-27): full check: new, foreign and unreadable companies, limits reached, phone size
- **Done when:** a first-time visitor can open any company, understand what is loaded and why they are waiting, and reach every feature.

## Test set (confirmed 2026-11-24)

Six retailers that differ in size and format, plus one non-retail crash test. Details and reasons in `docs/decisions.md`.

| Slot | Company | Ticker | CIK | Fiscal year end |
| --- | --- | --- | --- | --- |
| Big box / general merchandise | Walmart | WMT | 0000104169 | Jan 31 (fixed date) |
| Big box / general merchandise | Target | TGT | 0000027419 | Saturday nearest Jan 31 (52/53 weeks) |
| Warehouse club | Costco | COST | 0000909832 | Sunday nearest Aug 31 (52/53 weeks) |
| Grocery | Kroger | KR | 0000056873 | Saturday nearest Jan 31 (52/53 weeks) |
| Specialty apparel | Gap Inc. | GAP | 0000039911 | Saturday nearest Jan 31 (52/53 weeks) |
| Value / smaller retailer | Five Below | FIVE | 0001177609 | Saturday nearest Jan 31 (52/53 weeks) |
| Crash test (non-retail) | Adobe | ADBE | 0000796343 | Friday nearest Nov 30 (52/53 weeks) |
