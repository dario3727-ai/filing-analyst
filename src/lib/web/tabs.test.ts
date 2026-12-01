import { describe, expect, it } from "vitest";
import { parseTab, urlWithTab } from "./tabs.ts";

describe("parseTab", () => {
  it("opens Text only for ?tab=text, Numbers otherwise", () => {
    expect(parseTab("text")).toBe("text");
    expect([parseTab(undefined), parseTab("numbers"), parseTab("Text"), parseTab(["text"])]).toEqual(["numbers", "numbers", "numbers", "numbers"]);
  });
});

describe("urlWithTab", () => {
  it("records Text in the URL and drops the default, keeping the other parameters", () => {
    expect(urlWithTab("http://localhost:3000/company/TGT?from=2024&to=2025", "text")).toBe("/company/TGT?from=2024&to=2025&tab=text");
    expect(urlWithTab("http://localhost:3000/company/TGT?from=2024&tab=text&to=2025", "numbers")).toBe("/company/TGT?from=2024&to=2025");
  });
});
