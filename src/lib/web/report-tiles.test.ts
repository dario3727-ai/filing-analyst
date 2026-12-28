import { describe, expect, it } from "vitest";
import { additionFor, reportTiles, type TileFiling } from "./report-tiles.ts";

/** Filings from "2025:embedded 2024:listed …". */
const filings = (spec: string): TileFiling[] =>
  spec.split(" ").map((part) => {
    const [year, status] = part.split(":");
    return { id: Number(year), fiscal_year: Number(year), form: "10-K", status: status!, storage_path: status === "listed" ? null : "x" };
  });
const tiles = (spec: string, inUse: number[]) => reportTiles(filings(spec), inUse);

describe("reportTiles", () => {
  it("says which reports are in use, saved but cut off, available or unreadable, newest first", () => {
    const t = tiles("2020:embedded 2022:failed 2023:listed 2024:embedded 2025:embedded", [2024, 2025]);
    expect(t.map((x) => [x.year, x.state])).toEqual([
      [2025, "in_use"],
      [2024, "in_use"],
      [2023, "available"],
      [2022, "unreadable"],
      [2020, "saved"],
    ]);
  });

  it("offers a report again when it was saved but its text never finished", () => {
    expect(tiles("2025:downloaded", [])[0]).toMatchObject({ state: "available", canOpen: true });
  });
});

describe("additionFor", () => {
  it("adds the year before the ones in use on its own", () => {
    expect(additionFor(2023, tiles("2022:listed 2023:listed 2024:embedded 2025:embedded", [2024, 2025]))).toEqual({
      years: [2023],
      alsoNeeded: [],
      problem: null,
    });
  });

  it("includes the years in between when a further one is picked", () => {
    const a = additionFor(2021, tiles("2021:listed 2022:listed 2023:listed 2024:embedded", [2024]));
    expect(a).toEqual({ years: [2021, 2022, 2023], alsoNeeded: [2022, 2023], problem: null });
  });

  it("reaches forward to a newer report too", () => {
    expect(additionFor(2026, tiles("2024:embedded 2025:listed 2026:listed", [2024])).years).toEqual([2025, 2026]);
  });

  it("doesn't download a saved year again: it only bridges", () => {
    expect(additionFor(2021, tiles("2021:listed 2022:embedded 2023:listed 2024:embedded", [2024]))).toMatchObject({ years: [2021, 2023], problem: null });
  });

  it("starts from the newest readable report when none is in use", () => {
    expect(additionFor(2023, tiles("2023:listed 2024:listed 2025:failed", [])).years).toEqual([2023, 2024]);
  });

  it("explains a year cut off by an unreadable or missing one", () => {
    expect(additionFor(2022, tiles("2022:listed 2023:failed 2024:embedded", [2024])).problem).toMatch(/FY2023 can't be read/);
    expect(additionFor(2022, tiles("2022:listed 2024:embedded", [2024])).problem).toMatch(/FY2023 isn't listed/);
  });

  it("stops at five downloads at a time", () => {
    const spec = "2019:listed 2020:listed 2021:listed 2022:listed 2023:listed 2024:listed 2025:embedded";
    expect(additionFor(2020, tiles(spec, [2025])).problem).toBeNull();
    expect(additionFor(2019, tiles(spec, [2025])).problem).toMatch(/needs 6 reports.*at most 5/);
  });
});
