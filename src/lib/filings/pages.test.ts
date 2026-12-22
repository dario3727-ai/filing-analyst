import { describe, expect, it } from "vitest";
import { htmlToBlocks, type Block } from "./blocks.ts";
import { pagesLabel, withTrustedPages } from "./pages.ts";

const page = (n: number, words: number): Block => ({ text: Array.from({ length: words }, () => "w").join(" "), page: n, kind: "text" });

describe("page numbers", () => {
  it("labels one page, a range, and nothing when pages are unknown", () => {
    expect(pagesLabel(35, 35)).toBe("p. 35");
    expect(pagesLabel(36, 37)).toBe("pp. 36–37");
    expect(pagesLabel(1, 1)).toBeNull();
  });
  it("doesn't trust a long file with only a few page breaks", () => {
    expect(withTrustedPages([page(1, 9000), page(2, 9000)]).map((b) => b.page)).toEqual([1, 1]);
    expect(withTrustedPages([page(1, 500), page(2, 500)]).map((b) => b.page)).toEqual([1, 2]);
  });
});

describe("fixed-layout files (TSMC)", () => {
  const line = (top: number, text: string, style = "") =>
    `<div style="line-height:10pt;position:var(--position);top:${top}pt;width:612pt"><span style="${style}">${text} </span></div>`;
  const sheet = (body: string) => `<div style="--position:absolute;height:792pt;overflow:hidden;position:relative;width:612pt">${body}</div>`;
  const blocks = htmlToBlocks(
    sheet(line(100, "Cover")) +
      sheet(
        line(369, "Any global crisis could", "font-weight:bold") +
          line(381, "negatively affect our business.", "font-weight:bold") +
          line(393, "In recent times, several") +
          line(405, "crises affected business.") +
          line(429, "A new paragraph.") +
          line(441, "• a bullet"),
      ),
  );

  it("makes each page box a page and joins neighbouring lines into paragraphs", () => {
    expect(blocks).toEqual([
      { text: "Cover", page: 1, kind: "text" },
      { text: "Any global crisis could negatively affect our business.", page: 2, kind: "text", emphasis: true },
      { text: "In recent times, several crises affected business.", page: 2, kind: "text" },
      { text: "A new paragraph.", page: 2, kind: "text" },
      { text: "• a bullet", page: 2, kind: "text" },
    ]);
  });

  it("leaves lines apart in an ordinary file", () => {
    expect(htmlToBlocks(line(1, "one") + line(13, "two"))).toHaveLength(2);
  });
});
