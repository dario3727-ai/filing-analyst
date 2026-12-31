# Filer

**Live site: [filing-analyst.vercel.app](https://filing-analyst.vercel.app)**

Filer reads a public company's annual reports (10-K and 20-F) and helps explain *why* its numbers moved. Its answers link to the passages they came from, and their figures are checked against the data the company reported to the SEC.

![Apple's page: a short introduction with sources, then key financials for three years](docs/images/numbers.jpg)

## What it does

Search for a company that files with the SEC. If nobody has opened it before, Filer loads it on the spot, usually in about a minute.

- **Introduction.** A short paragraph on what the company does, with a source for every sentence.
- **Numbers.** Key financials and ratios for up to 10 years, year-over-year changes, and red flags such as receivables growing much faster than sales.
- **Ask the filings.** Questions in plain English, such as "Why did gross margin fall?". Click a citation and the report opens beside the answer with the passage highlighted.
- **What changed in Risk Factors.** This year's list of risks compared with last year's: new, removed and reworded, down to the word, with a short summary and a materiality rating for each change.

![An answer about Palantir's revenue, with the cited passage highlighted in the 10-K beside it](docs/images/ask.jpg)

## Why it exists

Ratios like EPS and gross margin are free on any finance site, so they aren't the product. The value is in the text: a 10-K often runs over 100 pages, and the reasons behind the numbers are buried in management's discussion and the risk factors. Filer does the first pass in seconds and shows its sources, so a person can verify it.

## How the answers stay honest

- **Numbers never come from the AI.** Key financials, ratios and red flags are calculated in code from the company's XBRL data.
- **Answers are grounded.** Claude answers only from the passages it is given and cites them. If the reports don't say, it says so.
- **Figures in an answer are checked** against XBRL and the cited text. Any that can't be verified are counted under the answer, not hidden.
- **Missing data is shown as missing.** A ratio that can't be calculated says "n/a" with the reason, instead of a guess.

## How it works

```mermaid
flowchart TD
    V[Visitor opens a company] --> Q{Already stored?}
    Q -- yes --> P[Company page]
    Q -- no --> N[SEC company facts, XBRL]
    N --> R[Ratios and red flags, in code]
    Q -- no --> D[Two newest annual reports]
    D --> S[Sections and passages]
    S --> E[Voyage embeddings]
    S --> I[Introduction, Claude Sonnet]
    S --> C[Risk Factors compared in code, summarized by Claude Haiku]
    R --> P
    E --> P
    I --> P
    C --> P
```

Each company is loaded once and stored, so later visits need no new AI work. The live AI call on a loaded company is a question:

question → embedding → search by meaning and by keyword → best passages and reported figures go to Claude with citations on → figures checked → answer with clickable sources

More detail: [docs/architecture.md](docs/architecture.md) and [docs/database-schema.md](docs/database-schema.md).

## Tech stack

| Layer | Choice |
| --- | --- |
| Language | TypeScript (strict) |
| Site and API routes | Next.js and React, on Vercel |
| Database and storage | Supabase (Postgres with pgvector) |
| Embeddings | Voyage AI (`voyage-4`, 1024 dimensions) |
| AI | Claude API: Sonnet for answers and introductions, Haiku for risk summaries |
| Tests | Vitest, run by GitHub Actions on every push |

## Data sources

All SEC data is free and needs no API key. Every request must send a `User-Agent` header with an app name and contact email, and stay under the SEC's limit of 10 requests per second.

| Source | Endpoint | Used for |
| --- | --- | --- |
| Submissions | `https://data.sec.gov/submissions/CIK##########.json` | Company details and the list of filings |
| Company facts | `https://data.sec.gov/api/xbrl/companyfacts/CIK##########.json` | All XBRL-tagged financial numbers |
| Filing documents | `https://www.sec.gov/Archives/edgar/data/...` | The 10-K HTML itself |

## Evaluation

`npm run eval` runs 58 questions through the same pipeline as `POST /api/ask` and grades every answer (run on 2026-11-25, once per variant, on the first test companies; not repeated since the site opened to other companies). The first eval exposed a gap; the fix is measured on the same cases:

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

## Costs and limits

The site runs on free plans apart from the Claude API. Loading a company costs roughly 10 cents, mostly for the introduction, and a question about 2 cents. An identical question asked again soon after reuses the stored answer.

Because anyone can open the site, everything that costs money has a daily cap: 50 new questions, 20 report downloads (about 10 companies) and 70 introductions, plus hourly limits per visitor for loading. Loading, downloads and introductions are each off unless switched on in the settings.

## Run it yourself

Developed on Linux (WSL on Windows). You need Node 24 (`.nvmrc`), a free Supabase project, and Claude and Voyage API keys.

```bash
git clone https://github.com/dario3727-ai/filing-analyst.git
cd filing-analyst
nvm use                      # Node 24, from .nvmrc
npm ci
cp .env.example .env.local   # then fill in the values
npm run check:env            # checks every variable without printing it
```

Connect the database once and create the tables:

```bash
npx supabase login
npx supabase link --project-ref <your-project-ref>
npm run db:migrate           # applies supabase/migrations/
npm run tickers:refresh      # copies the SEC's list of tickers, for the search; repeat weekly
npm run dev                  # http://localhost:3000
```

To load companies from the site, set `WEB_LOADS_ENABLED`, `TEXT_LOADS_ENABLED` and `INTROS_ENABLED` to `true` in `.env.local`. They can also be loaded from the terminal:

```bash
npm run ingest -- --ticker WMT --from 2023 --to 2025                # one company
npm run risks                                                       # compare Risk Factors year over year
npm run ask -- --ticker WMT --q "Why did gross margin change?"      # a cited answer
```

Checks (the same ones GitHub Actions runs):

```bash
npm run lint
npm run typecheck
npm test
```

**Deploying to Vercel:** import the repository, add the variables from `.env.local`, and deploy. Leave the three `_ENABLED` switches at `false` until the site has been checked.

## Known limitations

- **Annual reports only.** No 10-Qs, 8-Ks, news or market prices.
- **40-F filers (many large Canadian companies)** have numbers but no text yet.
- **Some reports can't be split into sections,** such as Shell's 20-F, so their text can't be searched. The page says so.
- **Banks, lenders and insurers** get fewer ratios and no red flags. Measures such as net interest margin aren't calculated yet.
- **Summaries and materiality ratings are written by AI** and can be wrong. The wording changes themselves are found by comparing the two texts in code.
- **The evaluation covers the first test companies,** not every kind of company the site can now load.
- Not investment advice.

## Project documents

- [docs/architecture.md](docs/architecture.md): components and data flow
- [docs/database-schema.md](docs/database-schema.md): tables and columns
- [docs/decisions.md](docs/decisions.md): every design decision, with the reasons and alternatives
- [docs/build-plan.md](docs/build-plan.md): milestones and progress
- [CLAUDE.md](CLAUDE.md): the instructions given to Claude Code, which was used to build this project
