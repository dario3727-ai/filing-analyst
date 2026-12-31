# Architecture

## Two phases

**Loading a company (once):** download, parse, calculate, embed and store everything. This happens when a visitor first opens the company, or ahead of time from the terminal (`npm run ingest`).
**Opening a loaded company:** read stored data. The live AI call is answering a question in Ask the filings.

## Loading from the site

The page asks `/api/companies/[ticker]/plan` what is missing, then calls one route per part, so no single request runs for long:

| Route | Does | Time limit |
| --- | --- | --- |
| `load` | Numbers: SEC facts, ratios, red flags. No AI | 120 s |
| `text-load` | One annual report: download, split, embed | 180 s |
| `intro` | The introduction, written by Sonnet and checked by code and Haiku | 120 s |
| `risk-load` | One pair of years: compared in code, summarized by Haiku | 180 s |

Each kind of load has an off switch, a daily cap and an hourly cap per visitor (a keyed hash, never the address itself). Loads are logged in `ingestion_runs`. A time limit equals the time after which a load counts as cut off, so a slow one can't run twice. Downloads stop when storage is 90% full.

## Ingestion pipeline

```mermaid
flowchart TD
    A[SEC submissions API] --> B[companies + filings]
    C[SEC companyfacts API] --> D[financial_facts]
    D --> E[ratios]
    E --> F[red_flags]
    B --> G[Download 10-K HTML]
    G --> H[Supabase Storage]
    H --> I[sections]
    I --> J[chunks]
    J --> K[Voyage embeddings]
    I --> L[Claude: compare Risk Factors]
    L --> M[risk_changes]
    B -.-> N[ingestion_runs log]
```

Order of a run for one company from the terminal:

1. **Submissions:** fetch company details and filing list. Upsert `companies`; insert `filings` for the annual reports in the requested fiscal-year window (`--from` / `--to`).
2. **Company facts:** fetch all XBRL facts. Keep annual facts for every year available (not just the window: it's one request either way and small), deduplicate, and insert into `financial_facts`.
3. **Ratios:** the ratio engine reads the company's sector profile and calculates each metric per fiscal year into `ratios`. Missing inputs → "not applicable" with a reason.
4. **Red flags:** each rule in the profile runs against the ratios. A rule that returns true writes a `red_flags` row.
5. **Documents:** download each 10-K (skip if already in Storage), save raw HTML to the `raw-filings` bucket.
6. **Sections:** the parser splits the HTML into standard items (1, 1A, 7, 7A, 8…), skipping the table of contents. Large financial-statement tables in Item 8 are skipped or simplified, since XBRL covers those numbers.
7. **Chunks:** each section is split into passages of a few hundred tokens with company, filing, section and page metadata.
8. **Embeddings:** chunks are sent to Voyage in batches; vectors are stored in `chunks.embedding`.
9. **Risk changes:** for each filing with a prior year loaded, Claude compares the two Risk Factors sections and classifies each difference as added, removed or reworded (Haiku; the Batch API from the terminal, normal calls on the site).
10. **Log:** `ingestion_runs` records start, finish, status, counts and any error.

Each step is idempotent: running it twice doesn't create duplicates.

## Question answering (Ask the filings)

```mermaid
flowchart LR
    Q[User question] --> E[Voyage embedding]
    E --> S[Hybrid search: pgvector + Postgres full-text]
    S --> P[Top 5-10 passages]
    X[Reported XBRL figures] --> C
    P --> C[Claude with citations enabled]
    C --> V[Check numbers against financial_facts]
    V --> A[Answer + clickable citations]
```

- Search is filtered to the selected company and fiscal years.
- The prompt tells Claude to answer only from the passages and to say what the filing doesn't state.
- Numbers in the answer are compared with `financial_facts`; mismatches are flagged, not hidden.
- Every question and answer is logged to `answers`.

## Showing a report

`/api/filing` reads the stored HTML from the private bucket and streams it in small pieces, because Vercel refuses a function's response over 4.5 MB unless it is streamed. The page shows it in a sandboxed frame that runs no scripts, and highlights the cited passage from outside.

## Components

| Component | Location |
| --- | --- |
| SEC client (rate limiter, User-Agent, retries) | `src/lib/sec/` |
| Loading steps, for the site and the terminal | `src/lib/ingest/`, `src/lib/text-load/` |
| Which parts a company still needs, and the progress bar | `src/lib/prepare/` |
| Sector profiles, ratio engine and red-flag rules | `src/metrics/` |
| 10-K and 20-F parser and passages | `src/lib/filings/` |
| Embeddings and search | `src/lib/voyage/`, `src/lib/search/` |
| Questions, citations and the number check | `src/lib/qa/` |
| Risk Factors comparison | `src/lib/risks/` |
| Introductions | `src/lib/intro/` |
| Pages and API routes | `src/app/`, `src/components/`, `src/lib/web/` |
| Evaluation | `eval/qa/`, `src/lib/eval/` |
| Terminal commands | `scripts/` |
