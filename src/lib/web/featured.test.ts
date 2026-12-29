import { describe, expect, it } from "vitest";
import { featuredCompanies, starterCompanies, type FeaturedCandidate } from "./featured.ts";

const company = (ticker: string, searchable = 2, hasIntro = true): FeaturedCandidate => ({ ticker, name: `${ticker} INC`, searchable, uncompared: 0, hasIntro });

describe("featuredCompanies", () => {
  it("offers only companies where everything is ready", () => {
    const shown = featuredCompanies([company("AAPL", 0), company("GAP", 3, false), company("WAL", 1), { ...company("NVDA"), uncompared: 1 }, company("WMT")]);
    expect(shown.map((c) => c.ticker)).toEqual(["WMT"]);
  });

  it("starts with the chosen ones and fills up by ticker", () => {
    const shown = featuredCompanies([company("TGT"), company("ADBE"), company("WMT"), company("PLTR")], 3);
    expect(shown.map((c) => c.ticker)).toEqual(["PLTR", "WMT", "ADBE"]);
  });

  it("labels them without the legal ending", () => {
    expect(featuredCompanies([{ ...company("KR"), name: "KROGER CO" }])).toEqual([{ ticker: "KR", label: "Kroger" }]);
  });
});

describe("starterCompanies", () => {
  const buttons = ["PLTR", "NVDA", "WMT", "COST", "KR", "FIVE"].map((t) => company(t));

  it("lists ready companies that don't have a button already", () => {
    const shown = starterCompanies([company("TGT"), company("AAPL", 0), ...buttons, company("ADBE")]);
    expect(shown.map((c) => c.ticker)).toEqual(["ADBE", "TGT"]);
    expect(shown.every((c) => c.loaded)).toBe(true);
  });

  it("repeats the ones with a button when there are no others", () => {
    expect(starterCompanies(buttons.slice(0, 2)).map((c) => c.ticker)).toEqual(["PLTR", "NVDA"]);
  });
});
