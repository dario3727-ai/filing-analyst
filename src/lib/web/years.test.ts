import { describe, expect, it } from "vitest";
import {
  describeYears,
  fiscalYearsLabel,
  initialNumberCount,
  isShown,
  nextPriorYear,
  numberYears,
  parseCount,
  selectableYears,
  textYears,
  urlWithCount,
  yearsInRange,
} from "./years.ts";

describe("selectableYears", () => {
  it("keeps only the latest unbroken run, so a gap can't be selected", () => {
    expect(selectableYears([2020, 2021, 2023, 2024])).toEqual([2023, 2024]);
  });
  it("sorts and de-duplicates", () => {
    expect(selectableYears([2025, 2023, 2024, 2024])).toEqual([2023, 2024, 2025]);
  });
  it("handles one year and none", () => {
    expect(selectableYears([2025])).toEqual([2025]);
    expect(selectableYears([])).toEqual([]);
  });
});

describe("numberYears", () => {
  it("takes the latest 10 years ending at the newest fact year", () => {
    expect(numberYears({ first: 2007, last: 2025 })).toEqual(yearsInRange({ from: 2016, to: 2025 }));
  });
  it("never starts before the first fact year", () => {
    expect(numberYears({ first: 2022, last: 2025 })).toEqual([2022, 2023, 2024, 2025]);
  });
  it("is empty without facts", () => {
    expect(numberYears(null)).toEqual([]);
  });
});

describe("parseCount and initialNumberCount", () => {
  it("reads small whole numbers within the limits", () => {
    expect(parseCount("5", 3, 1, 10)).toBe(5);
    expect(parseCount("40", 3, 1, 10)).toBe(10);
    expect(parseCount("0", 3, 1, 10)).toBe(1);
  });
  it("falls back for anything else", () => {
    expect(parseCount(undefined, 3, 1, 10)).toBe(3);
    expect(parseCount("2.5", 3, 1, 10)).toBe(3);
    expect(parseCount(["5"], 3, 1, 10)).toBe(3);
  });
  it("defaults numbers to 3, capped by what's available", () => {
    expect(initialNumberCount(undefined, 10)).toBe(3);
    expect(initialNumberCount(undefined, 2)).toBe(2);
    expect(initialNumberCount("8", 10)).toBe(8);
    expect(initialNumberCount("8", 0)).toBe(0);
  });
});

describe("textYears and nextPriorYear", () => {
  const run = [2023, 2024, 2025];
  it("defaults to the latest two downloaded years", () => {
    expect(textYears(run, undefined)).toEqual([2024, 2025]);
  });
  it("adds prior years on request, up to the whole run", () => {
    expect(textYears(run, "3")).toEqual(run);
    expect(textYears(run, "9")).toEqual(run);
  });
  it("never shows fewer than two, or all there is", () => {
    expect(textYears(run, "1")).toEqual([2024, 2025]);
    expect(textYears([2025], undefined)).toEqual([2025]);
    expect(textYears([], undefined)).toEqual([]);
  });
  it("offers the year before the oldest shown only when it's downloaded", () => {
    expect(nextPriorYear(run, [2024, 2025])).toBe(2023);
    expect(nextPriorYear(run, run)).toBeNull();
    expect(nextPriorYear([], [])).toBeNull();
  });
});

describe("urlWithCount", () => {
  it("records a count and keeps other parameters", () => {
    expect(urlWithCount("http://x/company/TGT?tab=text", "years", 5, 3)).toBe("/company/TGT?tab=text&years=5");
  });
  it("leaves the default out of the URL", () => {
    expect(urlWithCount("http://x/company/TGT?years=5&tab=text", "years", 3, 3)).toBe("/company/TGT?tab=text");
  });
});

describe("isShown", () => {
  it("shows the newest `count` years", () => {
    expect(isShown(0, 3)).toBe(true);
    expect(isShown(2, 3)).toBe(true);
    expect(isShown(3, 3)).toBe(false);
    expect(isShown(-1, 3)).toBe(false);
  });
});

describe("yearsInRange and describeYears", () => {
  it("lists the years in a range", () => {
    expect(yearsInRange({ from: 2023, to: 2025 })).toEqual([2023, 2024, 2025]);
  });
  it("collapses runs", () => {
    expect(describeYears([2023, 2020, 2021])).toBe("2020–2021, 2023");
    expect(describeYears([2024])).toBe("2024");
    expect(describeYears([])).toBe("");
  });
});

describe("fiscalYearsLabel", () => {
  it("labels a run, a single year and none", () => {
    expect(fiscalYearsLabel([2023, 2024, 2025])).toBe("FY2023–FY2025");
    expect(fiscalYearsLabel([2025])).toBe("FY2025");
    expect(fiscalYearsLabel([])).toBe("none");
  });
});
