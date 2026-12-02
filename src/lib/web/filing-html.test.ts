import { describe, expect, it } from "vitest";
import { FILING_CSP, filingViewUrl, prepareFilingHtml, secFolderUrl } from "./filing-html.ts";

describe("filingViewUrl", () => {
  it("gives one link per filing and rejects bad ids", () => {
    expect(filingViewUrl(45)).toBe("/api/filing?filing=45");
    expect(() => filingViewUrl(0)).toThrow();
    expect(() => filingViewUrl(1.5)).toThrow();
  });
});

describe("secFolderUrl", () => {
  it("builds the filing's SEC folder and rejects bad input", () => {
    expect(secFolderUrl("0000027419", "0000027419-26-000010")).toBe("https://www.sec.gov/Archives/edgar/data/27419/000002741926000010/");
    expect(() => secFolderUrl("../x", "0000027419-26-000010")).toThrow();
  });
});

describe("prepareFilingHtml", () => {
  const base = "https://www.sec.gov/Archives/edgar/data/27419/000002741926000010/";
  it("adds a base right after head, replacing any existing one", () => {
    expect(prepareFilingHtml('<html><head lang="en"><base href="x"><title>t</title></head></html>', base)).toBe(
      `<html><head lang="en"><base href="${base}"><title>t</title></head></html>`,
    );
  });
  it("puts the base first when there's no head", () => {
    expect(prepareFilingHtml("<p>hi</p>", base)).toBe(`<base href="${base}"><p>hi</p>`);
  });
});

describe("FILING_CSP", () => {
  it("blocks scripts and lets only this site frame the filing", () => {
    expect(FILING_CSP).toContain("default-src 'none'");
    expect(FILING_CSP).not.toContain("script-src");
    expect(FILING_CSP).toContain("frame-ancestors 'self'");
  });
});
