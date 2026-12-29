import { describe, expect, it } from "vitest";
import { diffStats, diffWords, edits, MAX_DIFF_CELLS, onlyNumbersChanged, redline, tokenize } from "./diff.ts";

describe("diffWords", () => {
  it("finds a word-level rewording exactly (the 'could require' → 'has required' case)", () => {
    const ops = diffWords(
      "Changes in trade policy could require us to raise prices.",
      "Changes in trade policy have required us to raise prices.",
    );
    expect(ops).toEqual([
      { op: "equal", text: "Changes in trade policy" },
      { op: "delete", text: "could require" },
      { op: "insert", text: "have required" },
      { op: "equal", text: "us to raise prices." },
    ]);
    expect(edits(ops)).toEqual([{ before: "could require", after: "have required" }]);
    expect(diffStats(ops)).toEqual({ wordsAdded: 2, wordsRemoved: 2, wordsKept: 8 });
  });

  it("handles added and removed sentences, and identical text", () => {
    const added = diffWords("Tariffs raise costs.", "Tariffs raise costs. The Supreme Court ruled in 2026.");
    expect(edits(added)).toEqual([{ before: "", after: "The Supreme Court ruled in 2026." }]);
    const removed = diffWords("COVID-19 disrupted stores. Tariffs raise costs.", "Tariffs raise costs.");
    expect(edits(removed)).toEqual([{ before: "COVID-19 disrupted stores.", after: "" }]);
    expect(diffWords("Same text.", "Same text.")).toEqual([{ op: "equal", text: "Same text." }]);
  });

  it("still finds the small changes in a very long risk (NVIDIA's 4,000-word regulation risk)", () => {
    const sentence = (i: number) => `Rule ${i} may limit what we sell in market ${i} and raise costs.`;
    const old = Array.from({ length: 400 }, (_, i) => sentence(i));
    const next = old.map((s, i) => (i === 200 ? s.replace("may limit", "has limited") : s));
    next.splice(100, 1); // one sentence gone
    next.splice(300, 0, "A new export rule took effect."); // one added
    // Different first and last sentences, so the shared start and end can't shrink the comparison.
    const [a, b] = [["Old start.", ...old, "Old end."].join(" "), ["New start.", ...next, "New end."].join(" ")];
    expect(tokenize(a).length * tokenize(b).length).toBeGreaterThan(MAX_DIFF_CELLS);

    const ops = diffWords(a, b);
    expect(edits(ops)).toEqual([
      { before: "Old", after: "New" },
      { before: sentence(100), after: "" },
      { before: "may limit", after: "has limited" },
      { before: "", after: "A new export rule took effect." },
      { before: "Old", after: "New" },
    ]);
    // Both versions can be rebuilt word for word.
    const without = (op: string) => ops.filter((o) => o.op !== op).map((o) => o.text).join(" ");
    expect(without("insert")).toBe(a);
    expect(without("delete")).toBe(b);
  });

  it("treats huge rewrites as a full replacement instead of building a giant table", () => {
    const a = Array.from({ length: 3000 }, (_, i) => `a${i}`).join(" ");
    const b = Array.from({ length: 3000 }, (_, i) => `b${i}`).join(" ");
    expect(diffWords(a, b).map((o) => o.op)).toEqual(["delete", "insert"]);
  });
});

describe("redline", () => {
  const show = (a: string, b: string) =>
    redline(diffWords(a, b), a, b).map((p) => p.map((o) => (o.op === "equal" ? o.text : o.op === "delete" ? `[-${o.text}-]` : `[+${o.text}+]`)).join(" "));

  it("keeps the unchanged words around each change, and the paragraphs", () => {
    expect(show("Trade\nTariffs could raise costs.\n\nWe import goods.", "Trade\nTariffs have raised costs.\n\nWe import goods.")).toEqual([
      "Trade",
      "Tariffs [-could raise-] [+have raised+] costs.",
      "We import goods.",
    ]);
  });

  it("holds the same edits as the diff it came from, also across a paragraph break", () => {
    const [a, b] = ["One two.\nGone now.\nThree four.", "One 2.\nThree 4.\nNew end."];
    const ops = diffWords(a, b);
    expect(edits(redline(ops, a, b).flat())).toEqual(edits(ops));
  });

  it("keeps a paragraph whole when its first words were reworded", () => {
    expect(show("Intro.\nOur stores may close.", "Intro.\nMany shops may close.")).toEqual(["Intro.", "[-Our stores-] [+Many shops+] may close."]);
  });

  it("gives a removed and an added paragraph their own place", () => {
    expect(show("One.\nGone now.\nThree.", "One.\nThree.")).toEqual(["One.", "[-Gone now.-]", "Three."]);
    expect(show("One.\nThree.", "One.\nBrand new.\nThree.")).toEqual(["One.", "[+Brand new.+]", "Three."]);
    expect(show("One.\nGone now.\nThree.", "One.\nBrand new.\nThree.")).toEqual(["One.", "[-Gone now.-]", "[+Brand new.+]", "Three."]);
  });
});

describe("onlyNumbersChanged", () => {
  it("is true when only years or references changed", () => {
    expect(onlyNumbersChanged(diffWords("In fiscal 2024, see Note 20.", "In fiscal 2025, see Note 22."))).toBe(true);
    expect(onlyNumbersChanged(diffWords("Tariffs could raise costs.", "Tariffs have raised costs."))).toBe(false);
    expect(onlyNumbersChanged(diffWords("Same.", "Same."))).toBe(false);
  });
});
