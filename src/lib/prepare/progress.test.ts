import { describe, expect, it } from "vitest";
import { FIRST_STEPS, type Step } from "./prepare.ts";
import { percentLoaded, secondsLeft, timeLeft } from "./progress.ts";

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

describe("timeLeft", () => {
  const done = { state: "done", startedAt: 0 } as const;

  it("counts parts that run side by side once", () => {
    // 10 numbers + 23 report + the longer of 23 intro and 23 + 14 report and comparison.
    expect(secondsLeft(with_({ numbers: { startedAt: 0 } }), 0)).toBe(70);
    expect(timeLeft(with_({ numbers: { startedAt: 0 } }), 0)).toBe("About a minute left");
  });

  it("goes down as parts run and finish", () => {
    const second = with_({ numbers: done, "report-1": done, intro: { state: "running", startedAt: 30_000 }, "report-2": { state: "running", startedAt: 30_000 } });
    expect(timeLeft(second, 30_000)).toBe("About 40 seconds left");
    expect(timeLeft(second, 45_000)).toBe("About 30 seconds left");
    const last = with_({ numbers: done, "report-1": done, intro: done, "report-2": done, compare: { state: "running", startedAt: 60_000 } });
    expect(timeLeft(last, 66_000)).toBe("A few seconds left");
  });

  it("doesn't count what was there already", () => {
    const had = { state: "done" } as const;
    expect(secondsLeft(with_({ numbers: had, "report-1": had, "report-2": had, compare: had, intro: { state: "running", startedAt: 0 } }), 3000)).toBe(20);
  });

  it("says so before it knows, and when a part is late", () => {
    expect(timeLeft(FIRST_STEPS, 5000)).toBe("Estimating time left");
    expect(timeLeft(with_({ numbers: { startedAt: 0 } }), 31_000)).toBe("Taking longer than usual");
  });
});
