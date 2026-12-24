import { describe, expect, it, vi } from "vitest";
import type { CreateMessage } from "../qa/answer.ts";
import { buildIntroRequest, CHECK_MODEL, findFigures, introProblems, MAX_ATTEMPTS, parseCheck, passagesWithinCap, toSentences, writeIntro, type IntroPassage } from "./write.ts";

const DEERE = { name: "Deere & Company", ticker: "DE", fiscalYear: 2026, form: "10-K" };
const PASSAGES: IntroPassage[] = [
  { id: 0, heading: "Products", text: "Tractors and harvesters." },
  { id: 1, heading: "Finance", text: "Lends to buyers." },
];

type Reply = Awaited<ReturnType<CreateMessage>>;
/** A reply made of [text, cited passage index?] stretches. */
function reply(parts: [string, number?][], stop = "end_turn"): Reply {
  return {
    model: "claude-sonnet-5-5",
    stop_reason: stop,
    usage: { input_tokens: 1000, output_tokens: 100 },
    content: parts.map(([text, i]) => ({
      type: "text",
      text,
      citations: i === undefined ? null : [{ type: "search_result_location", search_result_index: i, source: `chunk:${i}`, cited_text: PASSAGES[i]!.text }],
    })),
  } as unknown as Reply; // only the fields the code reads
}

const LONG = "Deere builds machines for farmers and builders and sells them through dealers in most of the places where people grow crops today. ";
const GOOD: [string, number?][] = [[LONG, 0], [LONG.replace("Deere", "It"), 1], [LONG.replace("Deere", "The company"), 0]];

describe("toSentences", () => {
  it("gives a sentence every passage cited inside it, most used first", () => {
    const { content } = reply([["Deere makes tractors, harvesters and mowers", 0], [" and "], ["lends to buyers", 1], [". It began long ago."]]);
    const segments = (content as { text: string; citations: { cited_text: string }[] | null }[]).map((b) => ({
      text: b.text,
      citations: (b.citations ?? []).map((c) => ({ passageId: 0, citedText: c.cited_text })),
    }));
    expect(toSentences(segments)).toEqual([
      { text: "Deere makes tractors, harvesters and mowers and lends to buyers.", sources: ["Tractors and harvesters.", "Lends to buyers."] },
      { text: "It began long ago.", sources: [] },
    ]);
  });

  it("doesn't end a sentence at initials inside a name, but does at the end of one", () => {
    const texts = (text: string) => toSentences([{ text, citations: [] }]).map((s) => s.text);
    expect(texts("It runs the J.P. Morgan and Chase brands. It sells in the U.S. The rest is abroad.")).toEqual([
      "It runs the J.P. Morgan and Chase brands.",
      "It sells in the U.S.",
      "The rest is abroad.",
    ]);
  });

  it("doesn't end a sentence at an abbreviation or a price", () => {
    const texts = (text: string) => toSentences([{ text, citations: [] }]).map((s) => s.text);
    expect(texts("Gap Inc. sells clothes. Most items cost $5.50 or less.")).toEqual(["Gap Inc. sells clothes.", "Most items cost $5.50 or less."]);
  });
});

describe("findFigures", () => {
  it.each([
    ["over 95% of purchases", ["95%"]],
    ["about 95 percent", ["95 percent"]],
    ["roughly 7,100 locations", ["7,100"]],
    ["63 million households and $39.5 billion", ["63 million", "$39.5 billion"]],
    ["it has 7100 stores", ["7100"]],
  ])("finds %s", (text, figures) => expect(findFigures(text)).toEqual(figures));

  it("lets years, consumer prices, small counts and names through", () => {
    expect(findFigures("Since 1837, 3M and the 737 sold at $5 and below on 1688.com in 46 states in 2025.")).toEqual([]);
  });
});

describe("introProblems", () => {
  const sentence = (text: string, sources = ["x"]) => ({ text, sources });
  it("passes a cited paragraph of a sensible length", () => {
    expect(introProblems(["Deere", "It", "The company"].map((name) => sentence(LONG.replace("Deere", name))))).toEqual([]);
  });
  it("names a figure, a missing citation and a wrong length", () => {
    const problems = introProblems([sentence("It earns 40% abroad."), sentence("It is large.", [])]);
    expect(problems).toHaveLength(3);
    expect(problems[0]).toMatchObject({ sentence: 0 });
    expect(problems[0]!.text).toContain('"40%"');
    expect(problems[1]!.text).toContain("no citation");
    expect(problems[2]!.text).toContain("7 words");
  });
});

describe("passagesWithinCap", () => {
  it("keeps the start of a long section, and always one passage", () => {
    const long = [0, 1, 2].map((id) => ({ id, heading: null, text: "word ".repeat(100) }));
    expect(passagesWithinCap(long, 300).map((p) => p.id)).toEqual([0, 1]);
    expect(passagesWithinCap(long, 1)).toHaveLength(1);
  });
});

/** The checker's verdict: the sentence numbers (1 = first) it calls misleading. */
const verdict = (...bad: number[]) =>
  reply([[JSON.stringify({ sentences: [1, 2, 3, 4, 5, 6, 7].map((number) => ({ number, misleading: bad.includes(number), reason: bad.includes(number) ? "The passage says otherwise." : "Supported." })) })]]);

/** Answers drafts and checks from two lists, the last one repeating. */
function claude(drafts: Reply[], verdicts: Reply[] = [verdict()]) {
  const next = (list: Reply[]) => (list.length > 1 ? list.shift()! : list[0]!);
  const create = vi.fn<CreateMessage>(async (p) => next(p.model === CHECK_MODEL ? verdicts : drafts));
  const calls = (check: boolean) => create.mock.calls.map(([p]) => p).filter((p) => (p.model === CHECK_MODEL) === check);
  return { create, drafts: () => calls(false), checks: () => calls(true) };
}

describe("parseCheck", () => {
  it("throws without a usable verdict, so an unchecked intro is never shown", () => {
    expect(() => parseCheck(reply([["Looks fine to me"]]), [])).toThrow("no verdict");
    expect(() => parseCheck(reply([['{"sentences":[]}']], "max_tokens"), [])).toThrow("no verdict");
    // A sentence it skipped wasn't checked.
    expect(() => parseCheck(reply([['{"sentences":[]}']]), [{ text: "It sells.", sources: ["x"] }])).toThrow("no verdict");
  });
});

describe("writeIntro", () => {
  it("keeps a draft that passes both checks, and counts the cost of both calls", async () => {
    const c = claude([reply(GOOD)]);
    const intro = await writeIntro(DEERE, PASSAGES, c.create);
    expect(intro).toMatchObject({ status: "written", problems: [], attempts: 1, inputTokens: 2000, outputTokens: 200 });
    expect(intro.sentences).toHaveLength(3);
    // Sonnet: 1,000 in at $2 and 100 out at $10; Haiku: at $0.10 and $0.50, all per million.
    expect(intro.costUsd).toBeCloseTo(0.003 + 0.00015, 8);
  });

  it("sends a draft with a figure back without paying for the second check", async () => {
    const c = claude([reply([...GOOD, ["Nearly 40% is abroad.", 1]]), reply(GOOD)]);
    const intro = await writeIntro(DEERE, PASSAGES, c.create);
    expect(intro).toMatchObject({ status: "written", attempts: 2 });
    expect(intro.problems[0]).toContain('"40%"');
    expect(c.checks()).toHaveLength(1);
    expect(JSON.stringify(c.drafts()[1]!.messages)).toContain("Nearly 40% is abroad.");
  });

  it("sends a draft with an unsupported sentence back with the checker's reason", async () => {
    const c = claude([reply(GOOD)], [verdict(2), verdict()]);
    expect(await writeIntro(DEERE, PASSAGES, c.create)).toMatchObject({ status: "written", attempts: 2 });
    expect(JSON.stringify(c.drafts()[1]!.messages)).toContain("The passage says otherwise.");
  });

  it("drops a sentence that is still wrong in the last draft", async () => {
    const c = claude([reply([...GOOD, ["It leads the world.", 1]])], [verdict(4)]);
    const intro = await writeIntro(DEERE, PASSAGES, c.create);
    expect(intro).toMatchObject({ status: "written", attempts: MAX_ATTEMPTS });
    expect(intro.sentences.map((s) => s.text)).not.toContain("It leads the world.");
    expect(intro.sentences).toHaveLength(3);
  });

  it.each([
    ["the first sentence is wrong", [verdict(1)]],
    ["too little would be left", [verdict(2)]],
  ])("shows nothing when %s", async (_, verdicts) => {
    const c = claude([reply(GOOD)], verdicts);
    const intro = await writeIntro(DEERE, PASSAGES, c.create);
    expect(intro.status).toBe("rejected");
    expect(c.drafts()).toHaveLength(MAX_ATTEMPTS);
  });

  it("never shows a paragraph written twice around a note (Five Below)", async () => {
    const c = claude([reply([...GOOD, ["Correction: here it is again. "], ...GOOD])]);
    const intro = await writeIntro(DEERE, PASSAGES, c.create);
    expect(intro.status).toBe("rejected");
    expect(intro.problems.join()).toContain("more than once");
  });

  it("treats the draft in hand as the last when time runs out", async () => {
    const c = claude([reply([...GOOD, ["It leads the world.", 1]])], [verdict(4)]);
    const intro = await writeIntro(DEERE, PASSAGES, c.create, () => true);
    expect(intro).toMatchObject({ status: "written", attempts: 1 });
    expect(intro.sentences).toHaveLength(3);
  });

  it("doesn't retry a refusal, or call Claude without passages", async () => {
    const c = claude([reply(GOOD, "refusal")]);
    expect(await writeIntro(DEERE, PASSAGES, c.create)).toMatchObject({ status: "rejected", attempts: 1, sentences: [] });
    expect(await writeIntro(DEERE, [], c.create)).toMatchObject({ status: "rejected", attempts: 0 });
    expect(c.create).toHaveBeenCalledOnce();
  });

  it("names the report's form in each passage's title", () => {
    expect(JSON.stringify(buildIntroRequest({ ...DEERE, form: "20-F" }, PASSAGES))).toContain("Deere & Company FY2026 20-F · Products");
  });
});
