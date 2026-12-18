// npm run tickers:refresh
// Copies the SEC's list of every ticker into sec_tickers (one SEC request),
// so search can offer any company. Run it weekly; scheduled once deployed.
import { refreshTickers } from "../src/lib/ingest/tickers-refresh.ts";
import { createSupabaseTickerStoreFromEnv } from "../src/lib/ingest/supabase-ticker-store.ts";
import { createSecClientFromEnv } from "../src/lib/sec/client.ts";

try {
  // Hard cap: one request, plus retries.
  const sec = createSecClientFromEnv(process.env, { maxRequests: 5 });
  const store = createSupabaseTickerStoreFromEnv(process.env);
  console.log("Refreshing the SEC ticker list...");
  const { stored, removed } = await refreshTickers(sec, store, () => new Date().toISOString());
  console.log(`Done. ${stored.toLocaleString("en-US")} tickers stored, ${removed} no longer listed removed; ${sec.requestCount} SEC request(s).`);
} catch (error) {
  console.error(`Ticker refresh failed: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
}
