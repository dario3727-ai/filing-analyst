import { describe, expect, it } from "vitest";
import type { SecClient } from "../sec/client.ts";
import { COMPANY_TICKERS_URL } from "../sec/urls.ts";
import { MIN_EXPECTED_TICKERS, refreshTickers, type TickerRow, type TickerStore } from "./tickers-refresh.ts";

/** A fake SEC client that serves one JSON body and records the URLs asked for. */
function fakeSec(body: unknown): SecClient & { urls: string[] } {
  const urls: string[] = [];
  return {
    urls,
    async getJson(url) {
      urls.push(url);
      return body;
    },
    getText: () => Promise.reject(new Error("not used")),
    getBytes: () => Promise.reject(new Error("not used")),
    get requestCount() {
      return urls.length;
    },
  };
}

function fakeStore(): TickerStore & { rows: TickerRow[]; deletedBefore: string[] } {
  const rows: TickerRow[] = [];
  const deletedBefore: string[] = [];
  return {
    rows,
    deletedBefore,
    async upsertTickers(batch) {
      rows.push(...batch);
      return batch.length;
    },
    async deleteTickersRefreshedBefore(time) {
      deletedBefore.push(time);
      return 3;
    },
  };
}

/** company_tickers.json shape: { "0": { cik_str, ticker, title }, ... } */
function tickerFile(count: number): Record<string, unknown> {
  const file: Record<string, unknown> = {
    "0": { cik_str: 104169, ticker: "WMT", title: "Walmart Inc." },
    "1": { cik_str: 1067983, ticker: "brk-b", title: "BERKSHIRE HATHAWAY INC" },
  };
  for (let i = 2; i < count; i++) file[String(i)] = { cik_str: 1000 + i, ticker: `T${i}`, title: `Company ${i}` };
  return file;
}

describe("refreshTickers", () => {
  it("stores every ticker with one refresh time, then deletes older rows", async () => {
    const sec = fakeSec(tickerFile(MIN_EXPECTED_TICKERS));
    const store = fakeStore();
    const result = await refreshTickers(sec, store, () => "2026-12-18T09:00:00.000Z");

    expect(sec.urls).toEqual([COMPANY_TICKERS_URL]);
    expect(result).toEqual({ stored: MIN_EXPECTED_TICKERS, removed: 3 });
    expect(store.rows[0]).toEqual({
      ticker: "WMT",
      cik: "0000104169",
      name: "Walmart Inc.",
      refreshed_at: "2026-12-18T09:00:00.000Z",
    });
    // Tickers are upper-cased and CIKs padded to 10 digits.
    expect(store.rows[1]).toMatchObject({ ticker: "BRK-B", cik: "0001067983" });
    expect(new Set(store.rows.map((r) => r.refreshed_at)).size).toBe(1);
    // Deletes only rows the refresh didn't touch.
    expect(store.deletedBefore).toEqual(["2026-12-18T09:00:00.000Z"]);
  });

  it("changes nothing when the SEC list is suspiciously short", async () => {
    const store = fakeStore();
    await expect(refreshTickers(fakeSec(tickerFile(100)), store, () => "t")).rejects.toThrow(/only 100 entries/);
    expect(store.rows).toEqual([]);
    expect(store.deletedBefore).toEqual([]);
  });
});
