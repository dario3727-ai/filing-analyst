import { describe, expect, it } from "vitest";
import { defaultYears, estimateTextLoad, formatUsd, formatWait, MAX_YEARS_PER_LOAD, SECONDS_PER_10K } from "./estimate.ts";

describe("estimateTextLoad", () => {
  it("prices the recommended two years: one pair, about half a cent", () => {
    const e = estimateTextLoad([2024, 2025]);
    expect(e.toDownload).toEqual([2024, 2025]);
    expect(e.newPairs).toEqual([[2024, 2025]]);
    // 18 summaries × (1,624 in × $0.10 + 171 out × $0.50) per million tokens.
    expect(e.claudeCost).toEqual({ low: 0.002727, typical: 0.004462, high: 0.023303 });
    // Two 10-Ks at 20 s, then 18 summaries 8 at a time: 3 rounds of 5 s.
    expect(e.waitSeconds).toBe(55);
    expect(e.problem).toBeNull();
  });

  it("scales with the number of back-to-back pairs: five years is four pairs", () => {
    const e = estimateTextLoad([2021, 2022, 2023, 2024, 2025]);
    expect(e.newPairs).toHaveLength(4);
    expect(e.claudeCost.typical).toBeCloseTo(4 * 0.004462, 5);
    expect(e.waitSeconds).toBe(5 * SECONDS_PER_10K + 9 * 5);
  });

  it("costs nothing from Claude for a single year: nothing to compare", () => {
    const e = estimateTextLoad([2025]);
    expect(e.newPairs).toEqual([]);
    expect(e.claudeCost).toEqual({ low: 0, typical: 0, high: 0 });
    expect(e.waitSeconds).toBe(SECONDS_PER_10K);
    expect(e.problem).toBeNull();
  });

  it("flags years a gap would leave unused, since the Text tab reads only the newest unbroken run", () => {
    const e = estimateTextLoad([2021, 2024, 2025]);
    expect(e.unusable).toEqual([2021]);
    expect(e.newPairs).toEqual([[2024, 2025]]);
    expect(e.problem).toMatch(/without gaps: 2021/);
  });

  it("counts only new downloads and new pairs when some years are already downloaded", () => {
    const e = estimateTextLoad([2022, 2023, 2024], [2023, 2024, 2025]);
    expect(e.toDownload).toEqual([2022]);
    expect(e.newPairs).toEqual([[2022, 2023]]);
    expect(e.problem).toBeNull();
  });

  it("refuses an empty selection and more than the maximum", () => {
    expect(estimateTextLoad([2025], [2025]).problem).toMatch(/at least one year/);
    const tooMany = Array.from({ length: MAX_YEARS_PER_LOAD + 1 }, (_, i) => 2015 + i);
    expect(estimateTextLoad(tooMany).problem).toMatch(new RegExp(`at most ${MAX_YEARS_PER_LOAD}`));
  });
});

describe("defaultYears", () => {
  it("ticks the two most recent years not downloaded yet", () => {
    expect(defaultYears([2019, 2020, 2021, 2022, 2023, 2024, 2025])).toEqual([2024, 2025]);
    expect(defaultYears([2021, 2022, 2023, 2024, 2025], [2024, 2025])).toEqual([2022, 2023]);
    expect(defaultYears([2025])).toEqual([2025]);
    expect(defaultYears([])).toEqual([]);
  });
});

describe("formatUsd and formatWait", () => {
  it("keeps fractions of a cent readable", () => {
    expect(formatUsd(0)).toBe("$0");
    expect(formatUsd(0.004462)).toBe("$0.0045");
    expect(formatUsd(0.017848)).toBe("$0.018");
    expect(formatUsd(0.002727)).toBe("$0.0027");
  });

  it("rounds waits to 5 seconds, or to minutes from 90 seconds", () => {
    expect(formatWait(20)).toBe("about 20 seconds");
    expect(formatWait(55)).toBe("about 55 seconds");
    expect(formatWait(2)).toBe("about 5 seconds");
    expect(formatWait(145)).toBe("about 2 minutes");
  });
});
