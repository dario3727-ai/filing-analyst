import { describe, expect, it } from "vitest";
import { FIRST_STEPS, type Step } from "./prepare.ts";
import { percentLoaded } from "./progress.ts";

const with_ = (changes: Record<string, Partial<Step>>): Step[] => FIRST_STEPS.map((s) => ({ ...s, ...changes[s.id] }));

describe("percentLoaded", () => {
  it("starts at 0, keeps moving, and never goes back over a whole load", () => {
    // Lululemon's load of 2026-12-27, in milliseconds.
    const at = (t: number): Step[] =>
      with_({
        numbers: { startedAt: 0, state: t < 7500 ? "running" : "done" },
        "report-1": t < 7500 ? {} : { startedAt: 7500, state: t < 29300 ? "running" : "done" },
        "report-2": t < 29300 ? {} : { startedAt: 29300, state: t < 45200 ? "running" : "done" },
        intro: t < 29300 ? {} : { startedAt: 29300, state: t < 54200 ? "running" : "done" },
        compare: t < 45800 ? {} : { startedAt: 45800, state: t < 58100 ? "running" : "done" },
      });
    let last = percentLoaded(at(0), 0);
    expect(last).toBe(0);
    for (let t = 500; t < 58100; t += 500) {
      const now = percentLoaded(at(t), t);
      expect(now).toBeGreaterThanOrEqual(last);
      expect(now).toBeLessThan(100);
      last = now;
    }
    expect(last).toBeGreaterThan(85);
    expect(percentLoaded(at(58100), 58100)).toBe(100);
  });

  it("doesn't count what was there already", () => {
    const onlyIntro = with_({
      numbers: { state: "done" },
      "report-1": { state: "done" },
      "report-2": { state: "done" },
      compare: { state: "done" },
      intro: { state: "running", startedAt: 0 },
    });
    expect(percentLoaded(onlyIntro, 0)).toBe(0);
    expect(percentLoaded(onlyIntro, 23_000)).toBe(66);
  });

  it("doesn't claim a slow part is finished", () => {
    expect(percentLoaded(with_({ numbers: { startedAt: 0 } }), 600_000)).toBeLessThan(15);
  });
});
