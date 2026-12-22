// npm run risks [-- --ticker WMT] [-- --model sonnet]
// Compares each company's Risk Factors year over year (consecutive downloaded
// 10-Ks), has Claude summarize the changes in one Message Batch (Haiku by
// default, CLAUDE.md), and replaces the rows in risk_changes.
import { parseArgs } from "node:util";
import Anthropic from "@anthropic-ai/sdk";
import { createClient } from "@supabase/supabase-js";
import { DEV_MODEL, QA_MODEL } from "../src/lib/qa/answer.ts";
import { runRiskPipeline, type RiskCompany } from "../src/lib/risks/pipeline.ts";
import { supabaseRiskDeps } from "../src/lib/risks/supabase-deps.ts";
import { runBatch, type BatchApi } from "../src/lib/risks/summarize.ts";

const { values } = parseArgs({ options: { ticker: { type: "string" }, model: { type: "string" } } });
const model = values.model === "sonnet" ? QA_MODEL : DEV_MODEL;

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const secret = process.env.SUPABASE_SECRET_KEY;
if (!url || !secret || !process.env.ANTHROPIC_API_KEY) throw new Error("Missing Supabase or Anthropic settings (run npm run check:env)");
const db = createClient(url, secret, { auth: { persistSession: false } });
const anthropic = new Anthropic();

let query = db.from("companies").select("id, name, ticker, filings(fiscal_year, form, storage_path, status)").order("ticker");
if (values.ticker) query = query.eq("ticker", values.ticker.toUpperCase());
const { data, error } = await query;
if (error) throw new Error(error.message);
const companies: RiskCompany[] = ((data ?? []) as unknown as { id: number; name: string; ticker: string; filings: { fiscal_year: number; form: string; storage_path: string | null; status: string }[] }[]).map(
  (c) => {
    const usable = c.filings.filter((f) => f.storage_path && f.status !== "failed");
    return { id: Number(c.id), name: c.name, ticker: c.ticker, years: usable.map((f) => f.fiscal_year), forms: Object.fromEntries(usable.map((f) => [f.fiscal_year, f.form])) };
  },
);
if (companies.length === 0) throw new Error(values.ticker ? `${values.ticker} is not loaded` : "No companies loaded");

// The SDK's batches resource, narrowed to what runBatch uses.
const batches: BatchApi = {
  create: (body) => anthropic.messages.batches.create(body),
  retrieve: (id) => anthropic.messages.batches.retrieve(id),
  results: async (id) => (await anthropic.messages.batches.results(id)) as unknown as AsyncIterable<{ custom_id: string; result: { type: string; message?: Anthropic.Messages.Message } }>,
};

console.log(`Comparing Risk Factors for ${companies.map((c) => c.ticker).join(", ")} (summaries by ${model})...`);
const started = Date.now();
const result = await runRiskPipeline(companies, {
  model,
  ...supabaseRiskDeps(db),
  runBatch: (requests) => {
    if (requests.length > 0) console.log(`  submitting ${requests.length} summary requests as one batch...`);
    return runBatch(batches, requests, {
      onPoll: (c) => console.log(`  batch: ${c.succeeded} done, ${c.processing} processing, ${c.errored} errored`),
    });
  },
});

for (const p of result.pairs) {
  const c = p.counts;
  console.log(
    `  ${p.ticker.padEnd(5)} FY${p.fromYear}→FY${p.toYear}: ${c.added ?? 0} added, ${c.removed ?? 0} removed, ${c.modified ?? 0} modified, ${c.unchanged ?? 0} unchanged`,
  );
}
console.log(
  `Done in ${Math.round((Date.now() - started) / 1000)} s: ${result.rows} rows, ${result.summarized} new summaries, ${result.reused} reused, ${result.failed} without a summary (retried next run).`,
);
