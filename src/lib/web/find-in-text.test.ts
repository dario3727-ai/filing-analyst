import { describe, expect, it } from "vitest";
import { locate, normalizeForSearch, snippetFor } from "./find-in-text.ts";

describe("snippetFor", () => {
  it("skips a subheading and takes the opening words of the first real paragraph", () => {
    const content = "Share Repurchases\n\nDuring 2025 and 2024, we deployed $0.4 billion and $1.0 billion to repurchase shares. See Part II, Item 5.";
    // 14 words.
    expect(snippetFor(content)).toBe("During 2025 and 2024, we deployed $0.4 billion and $1.0 billion to repurchase shares.");
  });
  it("falls back to the first paragraph when none is long", () => {
    expect(snippetFor("Fiscal Year 2025 2024 Old Navy Global 3 %")).toBe("Fiscal Year 2025 2024 Old Navy Global 3 %");
    expect(snippetFor("")).toBe("");
  });
});

describe("normalizeForSearch", () => {
  it("ignores case, spacing, zero-width characters and curly quotes", () => {
    expect(normalizeForSearch("  Walmart’s  “Gross​ profit”\n rate ")).toBe("walmart's \"gross profit\" rate");
  });
});

describe("locate", () => {
  it("finds a snippet split across tags, with odd spacing and curly quotes", () => {
    const texts = ["Intro text. ", "During 2025 and", " 2024, we deployed ", "$0.4 billion", " to repurchase Target’s shares."];
    const hit = locate(texts, "during 2025 and 2024, we deployed $0.4 billion to repurchase Target's shares.");
    // Ends after the final "." of the last node, i.e. at its full length.
    expect(hit).toEqual({ start: { node: 1, offset: 0 }, end: { node: 4, offset: texts[4]!.length } });
  });
  it("finds words split by a tag with no space (Gross|profit)", () => {
    expect(locate(["Gross", "profit rate rose"], "gross profit rate")).toEqual({ start: { node: 0, offset: 0 }, end: { node: 1, offset: 11 } });
  });
  it("returns null when the snippet isn't there", () => {
    expect(locate(["Nothing relevant here."], "share repurchases")).toBeNull();
    expect(locate(["Anything"], "  ")).toBeNull();
  });
  it("handles a full 10-K's worth of text quickly (the first version took seconds)", () => {
    // About 10,000 text nodes and 280,000 characters, like a long 10-K, with the passage near the end.
    const texts = Array.from({ length: 10_000 }, (_, i) => `Paragraph ${i} of the annual report text. `);
    texts.push("Year-end inventory was ", "$12.3 billion", " in 2025.");
    const started = performance.now();
    const hit = locate(texts, "year-end inventory was $12.3 billion in 2025.");
    const ms = performance.now() - started;
    expect(hit).toEqual({ start: { node: 10_000, offset: 0 }, end: { node: 10_002, offset: 9 } });
    // Generous limit for slow machines; the fixed version takes tens of milliseconds.
    expect(ms).toBeLessThan(1000);
  });
});
