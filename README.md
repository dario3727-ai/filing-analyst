# Filing Analyst

An AI tool that reads 10-K filings and explains *why* the numbers moved, with every claim cited to the exact passage and checked against the company's reported data.

> Status: milestones 1–5 of 6 complete (eval: 100% on Sonnet and 98.3% on Haiku across 58 questions after the XBRL fix; see Evaluation). The web app (bare-bones on purpose) searches a loaded company, shows its numbers, and answers questions with clickable citations that open the 10-K section beside the answer. The pipeline loads a company's SEC data, computes ratios and red flags, and turns its 10-Ks into searchable passages; `POST /api/ask` answers questions with cited passages and checks every figure against XBRL (10 of 10 hand-written questions correct: [docs/checks/milestone-3-questions.md](docs/checks/milestone-3-questions.md)). Next: deploy (milestone 6). See [docs/build-plan.md](docs/build-plan.md).

## What it does

Pick a public company and Filing Analyst gives you three screens:

1. **Overview.** Key financials and ratios over three fiscal years, plus red flags your code detects automatically (for example, receivables growing much faster than revenue).
2. **Ask the filings.** Plain-English questions like "Why did gross margin fall?" answered from the 10-K text. Every claim links to its source passage, and any number in the answer is checked against the XBRL data.
3. **What changed.** This year's Risk Factors compared with last year's: risks added, removed and reworded, down to word-level changes like "could require" becoming "has required."

Design mockup of all three screens: [SEC Filing Analyst – app mockup](https://claude.ai/artifact/QMDG7sdxADinHYiEh4vSWR) (fictional company, sample data).

## Why it exists

Ratios like EPS and gross margin are free on any finance site, so they aren't the product. The value is in the text: a 10-K runs over 100 pages, and the *why* behind the numbers is buried in management's discussion and the risk factors. Filing Analyst does the first pass in seconds and shows its sources so a person can verify it.

Ratios still matter here, as the supporting layer:
- They check the AI's numbers (the "numbers checked" badge).
- They trigger red flags that point the user to the text that explains them.
- They give the eval suite known-correct answers to grade the AI against.

## Version one scope

- **Sector:** retail only, chosen on purpose. Retailers report similar metrics (revenue, cost of goods sold, inventory), so ratios and red flags behave consistently.
- **Companies:** Walmart, Target, Costco, Kroger, Gap and Five Below, plus Adobe (software) used only as a crash test.
- **Filings:** 10-Ks only, for a window of fiscal years chosen at ingestion (for example 2023–2025 while developing, longer for the demo). All XBRL financial data is stored for every year. The numbers show the latest 3 years (up to 10 on request); the text features cover the latest 2 downloaded 10-Ks, and earlier downloaded years can be added.
- **Out of scope for v1:** 10-Qs and 8-Ks, banks and insurers, loading companies on demand, user accounts.

The code is built so new sectors can be added later through sector profiles (see [CLAUDE.md](CLAUDE.md)), without rewriting the ratio engine.

## How it works

Most of the work happens ahead of time, once per filing. The ingestion worker runs in this order:

1. **SEC submissions API** → `companies` and `filings` rows
2. **SEC companyfacts API (XBRL)** → `financial_facts` → `ratios` → `red_flags`
3. **Download each 10-K** → Supabase Storage → `sections` → `chunks` → Voyage embeddings
4. **Claude compares Risk Factors** year over year → `risk_changes`
5. **Throughout:** every run is logged to `ingestion_runs`

When a user opens a company, the Overview and What changed screens read saved data, with no AI call. The only live AI call is on the Ask screen:

question → embedding → hybrid search (vector + keyword) over `chunks` → top passages + question sent to Claude with citations enabled → answer → numbers checked against XBRL → shown with clickable citations.

Details: [docs/architecture.md](docs/architecture.md) · [docs/database-schema.md](docs/database-schema.md)

## Tech stack

| Layer | Choice |
| --- | --- |
| Language | TypeScript (strict) |
| Frontend and API routes | Next.js, deployed on Vercel |
| Database, storage, auth | Supabase (Postgres + pgvector) |
| Ingestion worker | Node/TypeScript scripts run locally (`npm run ingest`), later on a schedule via GitHub Actions |
| Embeddings | Voyage AI (`voyage-4`, 1024 dimensions) |
| LLM | Claude API: Haiku for bulk and development work, Sonnet for Q&A and the demo |
| Tests | Vitest |
| CI | GitHub Actions |

## Data sources

All SEC data is free and needs no API key. Every request must send a `User-Agent` header with an app name and contact email, and stay under the SEC's limit of 10 requests per second.

| Source | Endpoint | Used for |
| --- | --- | --- |
| Submissions | `https://data.sec.gov/submissions/CIK##########.json` | Company details and the list of filings |
| Company facts | `https://data.sec.gov/api/xbrl/companyfacts/CIK##########.json` | All XBRL-tagged financial numbers |
| Filing documents | `https://www.sec.gov/Archives/edgar/data/...` | The 10-K HTML itself |

## Running costs

Fixed monthly cost during the build is $0: Supabase, Vercel Hobby, GitHub and Voyage (first 200M tokens) all fit free tiers. The Claude API is pay-per-use; the whole build is estimated at roughly $10–30 with a spend limit set and results cached. Optional later: Supabase Pro to stop the demo from pausing after a week of inactivity, and a custom domain.

## Setup

Developed on Linux (WSL on Windows; see [docs/decisions.md](docs/decisions.md)). You need Node 24 (`.nvmrc`), a free Supabase project and, for later milestones, Claude and Voyage API keys.

```bash
git clone https://github.com/dario3727-ai/filing-analyst.git
cd filing-analyst
nvm use                      # Node 24, from .nvmrc
npm ci
cp .env.example .env.local   # then fill in the values
npm run check:env            # checks every variable without printing it
```

Connect the database (once), then create the tables:

```bash
npx supabase login
npx supabase link --project-ref <your-project-ref>
npm run db:migrate           # applies supabase/migrations/ to the linked project
npm run tickers:refresh      # copies the SEC's list of every ticker into sec_tickers (weekly)
```

Load data and run the app:

```bash
npm run ingest -- --ticker WMT --from 2023 --to 2025   # one company
npm run ingest:test-set                                # all seven (default window 2023–2025)
npm run profile:coverage                               # which XBRL tag fed each input
npm run coverage                                       # which 10-K sections were found, per filing
npm run search -- --ticker WMT --q "Why did gross margin change?"   # hybrid search from the terminal
npm run ask -- --ticker WMT --q "Why did gross margin change?"      # cited answer (Haiku; add --model sonnet)
npm run check:questions                                # milestone 3 check: 10 questions on Sonnet, writes docs/checks/
npm run risks                                          # Risk Factors year over year → risk_changes (Haiku, one Message Batch)
npm run eval:cases                                     # regenerate the eval cases from XBRL
npm run eval -- --flow .claude/hillclimb/qa --variant baseline --model claude-sonnet-5-5   # run the eval (first run: add --approve-harness)
npm run dev                                            # http://localhost:3000 (search a loaded company)
```

Checks (the same ones CI runs on every push):

```bash
npm run lint
npm run typecheck
npm test
```

What `npm run ingest` does for one company, logged in `ingestion_runs`:
1. **Submissions:** company details and the 10-Ks in the fiscal-year window → `companies`, `filings`.
2. **Company facts:** every annual XBRL fact, all years, de-duplicated (latest filing wins) → `financial_facts`.
3. **Ratios:** 12 retail metrics per fiscal year, with stock-split adjustment, 53-week notes and "not applicable" reasons → `ratios`.
4. **Red flags:** five calibrated rules → `red_flags`.
5. **Documents:** each 10-K in the window, saved once as raw HTML to the `raw-filings` bucket (`{TICKER}/{fiscal_year}.htm`); later runs skip it.
6. **Parse:** Items 1, 1A, 7, 7A and 8 found in each saved 10-K and cut into ~300-token passages → `sections`, `chunks`. Already-parsed filings are skipped; add `--reparse` after a parser change.
7. **Embed:** each passage without an embedding is sent to Voyage (`voyage-4`, 1024 dimensions) with its section title as a prefix; skipped with a warning if `VOYAGE_API_KEY` isn't set.

## Evaluation

`npm run eval` runs 58 questions through the same pipeline as `POST /api/ask` and grades every answer (2026-11-25, one run per variant). The first eval exposed a gap; the fix is measured on the same cases:

| Metric | Sonnet 5.5 | Haiku 5.5 | **Sonnet + XBRL** | **Haiku + XBRL** |
| --- | --- | --- | --- | --- |
| **Correct** (all 58) | 79.3% (46/58) | 75.9% (44/58) | **100% (58/58)** | **98.3% (57/58)** |
| Numeric questions from XBRL (30): right figure, backed by a cited source | 19 | 18 | **30** | **30** |
| Questions a 10-K can't answer (10): says so | 10 | 10 | 10 | 10 |
| Explanation (8) / hand-written (10) questions | 7 / 10 | 7 / 9 | 8 / 10 | 8 / 9 |
| Answerable questions wrongly declined (of 46) | 7 | 7 | 0 | 1 |
| Cited claims backed by their source (Opus 5.5 judge) | 98.1% | 99.3% | 98.6% | 99.6% |
| Cost per question / median latency | $0.0135 / 3.4 s | $0.0009 / 4.8 s | $0.0192 / 3.7 s | $0.0012 / 4.8 s |

- **The finding that drove the fix:** in the first runs, 9 of Sonnet's 12 misses were figures that appear only in the Item 8 financial statement tables, which search leaves out because XBRL has them exactly; the app declined honestly. Now the company's key reported XBRL figures for the years asked about go to Claude as citable sources ("reported financial data (XBRL)"), so it quotes and cites the reported number. That fixed all 12 Sonnet misses and broke none.
- **Sonnet vs Haiku:** with the fix, Haiku scores 98.3% at $0.0012 a question, ahead of the original Sonnet on both quality and price. Haiku's one miss declined a question it could answer (Walmart's gross margin).
- **Caveats:** the eval is now near its ceiling, so it can't show further gains until harder cases are added (multi-year changes, segments, ratios, ambiguous wording). Numeric cases now test finding and citing the right reported figure for the right year, which is easier because the figures are sent along. The XBRL sources raise input tokens, about 40% more cost per Sonnet question.
- Cases, grader and results: `eval/qa/`, `src/lib/eval/grade.ts`, `.claude/hillclimb/qa/` (variants: baseline = Sonnet, v1 = Haiku, v2/v3 = with XBRL). Decisions: [docs/decisions.md](docs/decisions.md) (2026-11-25).

## Known limitations

- Retail only in v1. Ratios for other sectors may show as "not applicable."
- Answers come only from the filings loaded; the app doesn't use news or market prices.
- Not investment advice.

## Project documents

- [CLAUDE.md](CLAUDE.md): standing instructions for Claude Code
- [docs/architecture.md](docs/architecture.md): components and data flow
- [docs/database-schema.md](docs/database-schema.md): tables and columns (draft)
- [docs/build-plan.md](docs/build-plan.md): milestones, tasks and progress
- [docs/decisions.md](docs/decisions.md): decision log
- [docs/typescript-primer.md](docs/typescript-primer.md): TypeScript primer using this project's code
