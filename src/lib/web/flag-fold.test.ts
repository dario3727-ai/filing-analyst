import { describe, expect, it } from "vitest";
import { countFlags, foldedLabel, unfoldedAfter } from "./flag-fold.ts";

describe("countFlags", () => {
  const ages = [0, 2, 4, 4, 8];

  it("keeps the same flags visible when years are added, and folds the new ones", () => {
    expect(countFlags(ages, 3, 3)).toEqual({ visible: 2, folded: 0 });
    expect(countFlags(ages, 5, 3)).toEqual({ visible: 2, folded: 2 });
    expect(countFlags(ages, 10, 3)).toEqual({ visible: 2, folded: 3 });
  });

  it("drops flags of years taken away", () => {
    expect(countFlags(ages, 1, 3)).toEqual({ visible: 1, folded: 0 });
  });

  it("folds only years added after unfolding", () => {
    expect(countFlags(ages, 5, 5)).toEqual({ visible: 4, folded: 0 });
    expect(countFlags(ages, 9, 5)).toEqual({ visible: 4, folded: 1 });
  });
});

describe("unfoldedAfter", () => {
  it("stays when years are added, shrinks when they are taken away, never under 3", () => {
    expect(unfoldedAfter(3, 10)).toBe(3);
    expect(unfoldedAfter(7, 5)).toBe(5);
    expect(unfoldedAfter(7, 1)).toBe(3);
  });
});

describe("foldedLabel", () => {
  it("counts in words", () => {
    expect(foldedLabel({ visible: 2, folded: 1 })).toBe("One more red flag in earlier years");
    expect(foldedLabel({ visible: 1, folded: 2 })).toBe("Two more red flags in earlier years");
    expect(foldedLabel({ visible: 0, folded: 2 })).toBe("Two red flags in earlier years");
    expect(foldedLabel({ visible: 1, folded: 12 })).toBe("12 more red flags in earlier years");
  });
});
