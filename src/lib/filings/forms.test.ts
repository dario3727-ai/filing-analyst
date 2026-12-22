import { describe, expect, it } from "vitest";
import { readsText, reportName } from "./forms.ts";

describe("annual report forms", () => {
  it("reads the text of 10-Ks and 20-Fs, not 40-Fs", () => {
    expect(["10-K", "20-F", "40-F"].filter(readsText)).toEqual(["10-K", "20-F"]);
  });
  it("names the reports by their form, or 'annual report' for a mix", () => {
    expect(reportName(["20-F", "20-F"])).toBe("20-F");
    expect(reportName(["10-K"])).toBe("10-K");
    expect(reportName(["20-F", "10-K"])).toBe("annual report");
    expect(reportName([])).toBe("annual report");
  });
});
