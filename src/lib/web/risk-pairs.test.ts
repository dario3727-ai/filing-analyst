import { describe, expect, it } from "vitest";
import { changesTitle, choosePair, urlWithPair, yearPairs } from "./risk-pairs.ts";

describe("yearPairs and choosePair", () => {
  it("offers back-to-back years only, newest first", () => {
    expect(yearPairs([2023, 2024, 2025])).toEqual([{ from: 2024, to: 2025 }, { from: 2023, to: 2024 }]);
    expect(yearPairs([2021, 2023, 2024])).toEqual([{ from: 2023, to: 2024 }]);
    expect(yearPairs([2025])).toEqual([]);
  });

  it("opens the pair in the address, else the newest", () => {
    expect(choosePair([2023, 2024, 2025], "2024")).toEqual({ from: 2023, to: 2024 });
    for (const param of [undefined, "2019", "abc", ["2024"]]) expect(choosePair([2023, 2024, 2025], param)).toEqual({ from: 2024, to: 2025 });
    expect(choosePair([2025], "2025")).toBeNull();
  });
});

describe("urlWithPair", () => {
  it("records an older pair, keeps the rest, and leaves the newest out", () => {
    expect(urlWithPair("http://x/company/PLTR?years=5", 2024, 2025)).toBe("/company/PLTR?years=5&tab=text&changes=2024");
    expect(urlWithPair("http://x/company/PLTR?tab=text&changes=2024", 2025, 2025)).toBe("/company/PLTR?tab=text");
  });
});

describe("changesTitle", () => {
  it("uses the item number of the form", () => {
    expect(changesTitle(["10-K", "10-K"])).toBe("Changes made to Item 1A, Risk Factors");
    expect(changesTitle(["20-F", "20-F"])).toBe("Changes made to Item 3.D, Risk Factors");
    expect(changesTitle(["10-K", "20-F"])).toBe("Changes made to Risk Factors");
  });
});
