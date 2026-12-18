/**
 * TickerStore backed by Supabase (sec_tickers). Uses the SECRET key, so
 * server and scripts only; never import this from browser code.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Env } from "../env.ts";
import { createSecretClientFromEnv } from "./supabase-store.ts";
import type { TickerStore } from "./tickers-refresh.ts";

/** Rows per upsert request: ~10,000 tickers → 10 requests. */
const TICKER_BATCH_SIZE = 1000;

export function createSupabaseTickerStore(client: SupabaseClient): TickerStore {
  return {
    async upsertTickers(rows) {
      let written = 0;
      for (let i = 0; i < rows.length; i += TICKER_BATCH_SIZE) {
        const batch = rows.slice(i, i + TICKER_BATCH_SIZE);
        const { error, count } = await client.from("sec_tickers").upsert([...batch], { onConflict: "ticker", count: "exact" });
        if (error) throw new Error(`Supabase upsert tickers (rows ${i + 1}–${i + batch.length}) failed: ${error.message}`);
        written += count ?? batch.length;
      }
      return written;
    },

    async deleteTickersRefreshedBefore(time) {
      const { error, count } = await client.from("sec_tickers").delete({ count: "exact" }).lt("refreshed_at", time);
      if (error) throw new Error(`Supabase delete old tickers failed: ${error.message}`);
      return count ?? 0;
    },
  };
}

export function createSupabaseTickerStoreFromEnv(env: Env = process.env): TickerStore {
  return createSupabaseTickerStore(createSecretClientFromEnv(env));
}
