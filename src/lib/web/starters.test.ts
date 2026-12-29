import { describe, expect, it } from "vitest";
import { markStarters, STARTERS } from "./starters.ts";

const row = (ticker: string) => ({ ticker, name: `${ticker} INC`, cik: `cik-${ticker}` });

describe("markStarters", () => {
  it("keeps the mixed order; loaded companies don't move to the front", () => {
    const shown = markStarters([row("WMT"), row("KO"), row("AAPL")], new Map([["cik-WMT", "WMT"]]), ["AAPL", "WMT", "KO"]);
    expect(shown.map((c) => [c.ticker, c.loaded])).toEqual([["AAPL", false], ["WMT", true], ["KO", false]]);
  });

  it("leaves out a ticker the SEC doesn't list", () => {
    expect(markStarters([row("KO")], new Map(), ["GONE", "KO"]).map((c) => c.ticker)).toEqual(["KO"]);
  });

  it("opens a loaded company under the ticker its page uses", () => {
    expect(markStarters([row("GOOGL")], new Map([["cik-GOOGL", "GOOG"]]), ["GOOGL"])[0]!.ticker).toBe("GOOG");
  });

  it("names each company once", () => {
    expect(new Set(STARTERS).size).toBe(STARTERS.length);
  });
});
