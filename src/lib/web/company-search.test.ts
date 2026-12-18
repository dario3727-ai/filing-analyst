import { describe, expect, it } from "vitest";
import { cleanSearchQuery, escapeLike, MAX_QUERY_LENGTH, rankSearchResults } from "./company-search.ts";

describe("cleanSearchQuery", () => {
  it("trims, collapses spaces and keeps company-name punctuation", () => {
    expect(cleanSearchQuery("  procter   & gamble ")).toBe("procter & gamble");
    expect(cleanSearchQuery("BRK-B")).toBe("BRK-B");
    expect(cleanSearchQuery("brk.b")).toBe("brk.b");
    expect(cleanSearchQuery("L'Oréal")).toBe("L'Oréal");
  });

  it("drops characters that could act as wildcards or filters", () => {
    expect(cleanSearchQuery("wal*mart")).toBe("walmart");
    expect(cleanSearchQuery("a(b)c;")).toBe("abc");
  });

  it("rejects empty or punctuation-only queries and caps the length", () => {
    expect([cleanSearchQuery(null), cleanSearchQuery(""), cleanSearchQuery("  "), cleanSearchQuery("-.-")]).toEqual([
      undefined,
      undefined,
      undefined,
      undefined,
    ]);
    expect(cleanSearchQuery("x".repeat(200))).toHaveLength(MAX_QUERY_LENGTH);
  });
});

describe("escapeLike", () => {
  it("makes % and _ literal", () => {
    expect(escapeLike("100%_a\\b")).toBe("100\\%\\_a\\\\b");
  });
});

describe("rankSearchResults", () => {
  const candidates = [
    { ticker: "TH", name: "Target Hospitality Corp.", cik: "0001712189" },
    { ticker: "TGT", name: "TARGET CORP", cik: "0000027419" },
    { ticker: "STGT", name: "Some Target Fund", cik: "0000000001" },
    { ticker: "TGT", name: "TARGET CORP", cik: "0000027419" }, // found by two queries
  ];

  it("orders by match quality, marks loaded companies and removes duplicates", () => {
    const loaded = new Map([["0000027419", "TGT"]]);
    expect(rankSearchResults(candidates, loaded, "target")).toEqual([
      { ticker: "TGT", name: "TARGET CORP", loaded: true },
      { ticker: "TH", name: "Target Hospitality Corp.", loaded: false },
      { ticker: "STGT", name: "Some Target Fund", loaded: false },
    ]);
  });

  it("breaks ties in favor of loaded companies", () => {
    // Both names start with "Target"; alphabetically CBDY would come first.
    const tie = [{ ticker: "CBDY", name: "Target Group Inc.", cik: "0000000002" }, candidates[1]!];
    expect(rankSearchResults(tie, new Map([["0000027419", "TGT"]]), "target").map((r) => r.ticker)).toEqual(["TGT", "CBDY"]);
    expect(rankSearchResults(tie, new Map(), "target").map((r) => r.ticker)).toEqual(["CBDY", "TGT"]);
  });

  it("puts an exact ticker first", () => {
    expect(rankSearchResults(candidates, new Map(), "th").map((r) => r.ticker)).toEqual(["TH"]);
    expect(rankSearchResults(candidates, new Map(), "tgt")[0]?.ticker).toBe("TGT");
  });

  it("opens a loaded company under its stored ticker and merges its share classes", () => {
    const classes = [
      { ticker: "BRK-A", name: "BERKSHIRE HATHAWAY INC", cik: "0001067983" },
      { ticker: "BRK-B", name: "BERKSHIRE HATHAWAY INC", cik: "0001067983" },
    ];
    expect(rankSearchResults(classes, new Map([["0001067983", "BRK-B"]]), "brk")).toEqual([
      { ticker: "BRK-B", name: "BERKSHIRE HATHAWAY INC", loaded: true },
    ]);
    // Not loaded: each share class is its own result.
    expect(rankSearchResults(classes, new Map(), "brk").map((r) => r.ticker)).toEqual(["BRK-A", "BRK-B"]);
  });

  it("stops at the limit", () => {
    const many = Array.from({ length: 20 }, (_, i) => ({ ticker: `A${i}`, name: `Alpha ${i}`, cik: String(i).padStart(10, "0") }));
    expect(rankSearchResults(many, new Map(), "a", 8)).toHaveLength(8);
  });
});
