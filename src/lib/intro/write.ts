/**
 * The company intro (decisions 2026-12-23): the Business section of the
 * newest annual report → one paragraph in an analyst's voice, every sentence
 * tied to the passages it came from.
 *  - Sonnet writes and cites; code splits the reply into sentences and checks
 *    it: every sentence cited, no financial figures (those come from XBRL,
 *    never from Claude), a sensible length.
 *  - Code can't tell whether a sentence says what its passage says, so Haiku
 *    then reads each one beside the passages it cites, in a separate call.
 *  - A draft that fails goes back with the problems named. After the last
 *    draft the bad sentences are dropped, or, if too little is left, no intro
 *    is shown: better none than a wrong one.
 * The API call is passed in, so tests run without the network.
 */
import { estimateTokens } from "../filings/chunks.ts";
import { DEV_MODEL, parseAnswer, QA_MODEL, type AnswerSegment, type CreateMessage } from "../qa/answer.ts";
import { costUsd } from "../risks/direct.ts";

type Message = Awaited<ReturnType<CreateMessage>>;

export const INTRO_MODEL = QA_MODEL;
/** Haiku checks: on the first intros it caught every real mistake for under a tenth of a cent; Sonnet mostly quibbled. */
export const CHECK_MODEL = DEV_MODEL;
/** Hard cap on drafts per intro (CLAUDE.md: hard caps on loops). */
export const MAX_ATTEMPTS = 3;
/** The fewest sentences left after dropping bad ones from the last draft. */
export const MIN_SENTENCES = 3;
/** ...and the most words it may have; a little over the target is fine, a paragraph written twice is not. */
export const MAX_SHOWN_WORDS = 160;
/** The start of a very long section (Alibaba's): it opens with the overview, and the length is most of the cost. */
export const MAX_PASSAGE_TOKENS = 15_000;
export const MIN_WORDS = 55;
export const MAX_WORDS = 140;

export interface IntroPassage {
  id: number;
  heading: string | null;
  text: string;
}

export interface IntroSentence {
  text: string;
  /** The passages it cites, whole, most used first. */
  sources: string[];
}

export interface IntroCompany {
  name: string;
  ticker: string;
  fiscalYear: number;
  form: string;
}

export interface IntroResult {
  status: "written" | "rejected";
  sentences: IntroSentence[];
  /** What was wrong with each draft that didn't pass, in order. */
  problems: string[];
  attempts: number;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
}

export const INTRO_PROMPT = `You are an equity analyst introducing a company to a colleague who has never heard of it. Your paragraph sits at the top of the company's page, above its financial figures, and should make those figures easier to understand.

You are given the business section of the company's newest annual report as search results. Use only that. Do not add anything you remember about the company, even if you are sure of it.

Write one paragraph of 4 or 5 sentences, 80 to 110 words:
- First sentence: what the company does and for whom, concretely enough to picture. Name the company as people know it.
- Then explain how the business works: where the money really comes from, which part matters most, and what it depends on (a few customers, a supplier, a commodity, the weather, a regulator, a parent company).
- Bring out one or two things a casual reader would miss: a part of the business that is larger or smaller than its name suggests, an unusual arrangement, a weak spot, or two facts that mean more side by side. Say why each matters in a few words. Just make the point; never announce it ("notably", "a careful reader").

Accuracy:
- Any interpretation must follow directly from facts in the text. If the text does not support a point, leave it out.
- Call something large, small, main, most or growing, or a group of people small or few, only if the text says so or gives the numbers that show it. An amount alone does not show a share, and "next largest" needs every category compared.
- Keep the text's exceptions: if some stores, dealers or plants are owned and others are not, do not describe them all as one kind.

Leave out:
- mission statements, purposes, values, slogans, anything the company believes about itself, and its praise ("leading", "innovative", "trusted");
- facts true of almost any company: holiday seasonality, many suppliers, selling online, being regulated or having competitors;
- accounting details and plain lists of segments.

Figures: years and consumer prices are fine. Leave out all others: revenue, amounts, percentages and counts of stores, customers or locations. Put proportions in words ("about half", "nearly all"). That means no % sign and no number of a thousand or more except a year.
Style: plain words, active verbs, calm and specific. Prefer one telling detail to a list; never list more than three things in a row. Translate jargon. End on a fact about the business, not a summary.
No investment opinion or forecast, no heading, no bullet points, no bold, no mention of the report, the filing or search results. Support every sentence with a citation, the first one too.
Your reply is published as it is: the finished paragraph once, with no notes, corrections or second version.`;

/** The second reader (decisions 2026-12-23): sees only the sentences and the passages they cite. */
export const CHECK_PROMPT = `You check a short company introduction against its sources before it is published. Each sentence comes with the passages it cites.

For each sentence, compare every claim in it with its passages: who does what, what is largest or next largest, shares and comparisons, dates and time spans, "most", "all", "only", "main", and any conclusion drawn ("so", "because", "which shows"). For a ranking or a share, look at every category in the passage before accepting it. Check every word of size too ("small group", "few", "handful", "large", "minor"): the passages must say it or give numbers that show it, and a detail that adds a size nobody stated is a claim they don't contain.

A sentence is misleading only when a reader would be misled: a claim the passages contradict, a claim they don't contain, or wording so garbled it has no clear meaning. Rounding, plain rewording, and leaving things out are fine.
Return one entry per sentence, in order: first a short reason comparing it with the passage, then whether it is misleading.`;

const CHECK_SCHEMA = {
  type: "object",
  properties: {
    sentences: {
      type: "array",
      items: {
        type: "object",
        // The reason comes before the verdict, so the verdict follows from it. Asked only for the
        // bad ones, Haiku sometimes listed good sentences too, with "this is supported" as the reason.
        properties: { number: { type: "integer" }, reason: { type: "string" }, misleading: { type: "boolean" } },
        required: ["number", "reason", "misleading"],
        additionalProperties: false,
      },
    },
  },
  required: ["sentences"],
  additionalProperties: false,
};

/** A separate call with structured output: citations and structured output don't mix (CLAUDE.md). */
export function buildCheckRequest(sentences: readonly IntroSentence[]): Parameters<CreateMessage>[0] {
  const content = sentences
    .map((s, i) => `<sentence number="${i + 1}">\n${s.text}\n<passages>\n${s.sources.join("\n---\n")}\n</passages>\n</sentence>`)
    .join("\n\n");
  return {
    model: CHECK_MODEL,
    max_tokens: 6000,
    output_config: { effort: "medium", format: { type: "json_schema", schema: CHECK_SCHEMA } },
    system: CHECK_PROMPT,
    messages: [{ role: "user", content }],
  };
}

/** The sentences the check found misleading. Throws when there's no usable verdict: an unchecked intro isn't shown. */
export function parseCheck(message: Message, sentences: readonly IntroSentence[]): Problem[] {
  const text = message.content.map((b) => (b.type === "text" ? b.text : "")).join("");
  let found: unknown;
  try {
    found = (JSON.parse(text) as { sentences?: unknown }).sentences;
  } catch {
    found = undefined;
  }
  if (message.stop_reason !== "end_turn" || !Array.isArray(found) || found.length < sentences.length) throw new Error(`The intro check gave no verdict (${message.stop_reason})`);
  return (found as { number: number; reason: string; misleading: boolean }[]).flatMap(({ number, reason, misleading }) => {
    const s = sentences[number - 1];
    return s && misleading ? [{ sentence: number - 1, text: `This sentence isn't supported by its source: "${s.text}" ${reason}` }] : [];
  });
}

/** The section's passages up to the size cap, in order. */
export function passagesWithinCap(passages: readonly IntroPassage[], maxTokens = MAX_PASSAGE_TOKENS): IntroPassage[] {
  const kept: IntroPassage[] = [];
  let tokens = 0;
  for (const p of passages) {
    tokens += estimateTokens(p.text);
    if (kept.length > 0 && tokens > maxTokens) break;
    kept.push(p);
  }
  return kept;
}

const words = (text: string) => text.trim().split(/\s+/).filter(Boolean).length;
const countWords = (sentences: readonly IntroSentence[]) => sentences.reduce((n, s) => n + words(s.text), 0);
const repeats = (sentences: readonly IntroSentence[]) => new Set(sentences.map((s) => s.text)).size < sentences.length;
const hasContent = (text: string) => /[\p{L}\p{N}]/u.test(text);
const splitter = new Intl.Segmenter("en", { granularity: "sentence" });
/** A piece ending in one of these isn't the end of a sentence: "Gap Inc. sells…". */
const ABBREVIATION = /(?:^|[\s(])(?:Inc|Corp|Co|Cos|Ltd|Bros|St|No|Dr|Mr|Ms|vs)\.\s*$/;
/** Nor is one ending in initials ("J.P. Morgan", "U.S. Steel"), unless the next piece clearly starts a sentence. */
const INITIALS = /(?:^|[\s(])(?:[A-Z]\.)+\s*$/;
const SENTENCE_START = /^(?:The|It|Its|In|A|An|About|Nearly|Most|More|Yet|But|One|Two|Because|Customers|Sales)\b/;

/** Where each sentence starts and ends in the text. */
function sentenceSpans(text: string): { start: number; end: number }[] {
  const spans: { start: number; end: number }[] = [];
  let before = "";
  for (const { segment, index } of splitter.segment(text)) {
    const end = index + segment.length;
    const joined = ABBREVIATION.test(before) || (INITIALS.test(before) && !SENTENCE_START.test(segment));
    if (joined) spans.at(-1)!.end = end;
    else spans.push({ start: index, end });
    before = segment;
  }
  return spans.filter((s) => hasContent(text.slice(s.start, s.end)));
}

/**
 * Claude cites stretches of text, which can start or stop mid-sentence. A
 * sentence's sources are the passages cited by any stretch inside it.
 */
export function toSentences(segments: readonly AnswerSegment[]): IntroSentence[] {
  const text = segments.map((s) => s.text).join("");
  let at = 0;
  const cited = segments.map((s) => {
    const start = at;
    at += s.text.length;
    return { start, end: at, sources: s.citations.map((c) => c.citedText) };
  });
  return sentenceSpans(text).map(({ start, end }) => {
    const used = new Map<string, number>();
    for (const c of cited) {
      const shared = text.slice(Math.max(start, c.start), Math.min(end, c.end));
      if (c.start >= end || c.end <= start || !hasContent(shared)) continue;
      for (const source of c.sources) used.set(source, (used.get(source) ?? 0) + shared.length);
    }
    return {
      text: text.slice(start, end).replace(/\s+/g, " ").trim(),
      sources: [...used].sort((a, b) => b[1] - a[1]).map(([source]) => source),
    };
  });
}

/**
 * Figures that belong to the tables below the intro: percentages, amounts in
 * thousands or more, and long plain numbers. Years, consumer prices ("$5"),
 * small counts ("46 states") and names ("3M", "737", "1688.com") pass.
 */
const FIGURE =
  /[$€£¥]?\d[\d.,]*\s?(?:%|percent\b|per cent\b|(?:thousand|million|billion|trillion)\b)|[$€£¥]?\d{1,3}(?:,\d{3})+|[$€£¥]?\b\d{4,}\b(?!\.[a-z])/gi;

export function findFigures(text: string): string[] {
  return [...text.matchAll(FIGURE)].map((m) => m[0].trim()).filter((f) => !/^(?:1[789]|20)\d{2}$/.test(f));
}

/** Something wrong with a draft, in words Claude can act on. */
export interface Problem {
  /** The sentence it's about (0 = the first); null for the paragraph as a whole. */
  sentence: number | null;
  text: string;
}

/** What code can check in a draft; empty when it passes. */
export function introProblems(sentences: readonly IntroSentence[]): Problem[] {
  const problems: Problem[] = [];
  sentences.forEach((s, sentence) => {
    const figures = findFigures(s.text);
    if (figures.length > 0) problems.push({ sentence, text: `This sentence contains ${figures.map((f) => `"${f}"`).join(", ")}; say it in words or leave it out: "${s.text}"` });
    if (s.sources.length === 0) problems.push({ sentence, text: `This sentence has no citation; support it with one or leave it out: "${s.text}"` });
  });
  if (repeats(sentences)) problems.push({ sentence: null, text: "The paragraph is there more than once; write it once, without notes." });
  const count = countWords(sentences);
  if (count < MIN_WORDS || count > MAX_WORDS) problems.push({ sentence: null, text: `The paragraph has ${count} words; it should have 80 to 110.` });
  return problems;
}

export function buildIntroRequest(
  company: IntroCompany,
  passages: readonly IntroPassage[],
  rejected?: { text: string; problems: readonly string[] },
): Parameters<CreateMessage>[0] {
  const ask = `Write the introduction for ${company.name} (${company.ticker}).`;
  const again = rejected
    ? `\n\nAn earlier draft broke the rules:\n<draft>\n${rejected.text}\n</draft>\n\nProblems:\n${rejected.problems.map((p) => `- ${p}`).join("\n")}\n\nWrite the paragraph again with these fixed and the rest kept. The draft is shown without its citations: cite the search results again for every sentence, including those you keep.`
    : "";
  return {
    model: INTRO_MODEL,
    max_tokens: 8000,
    output_config: { effort: "medium" },
    system: INTRO_PROMPT,
    messages: [
      {
        role: "user",
        content: [
          ...passages.map((p, i) => ({
            type: "search_result" as const,
            source: `chunk:${p.id}`,
            title: `${company.name} FY${company.fiscalYear} ${company.form} · ${p.heading ?? "Business"}`,
            content: [{ type: "text" as const, text: p.text }],
            citations: { enabled: true },
            // A second draft reads the same passages from the cache.
            ...(i === passages.length - 1 ? { cache_control: { type: "ephemeral" as const } } : {}),
          })),
          { type: "text" as const, text: ask + again },
        ],
      },
    ],
    // If a safety classifier declines, the API re-runs the request on a fallback model (as in qa/answer.ts).
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
  };
}

/** Dollars for one reply. Cached passages cost 1.25 times the input price to write and at most a tenth to read. */
function replyCost(usage: Message["usage"], model: string): number {
  const input = usage.input_tokens + 1.25 * (usage.cache_creation_input_tokens ?? 0) + 0.1 * (usage.cache_read_input_tokens ?? 0);
  return costUsd({ inputTokens: input, outputTokens: usage.output_tokens }, model) ?? 0;
}

export async function writeIntro(
  company: IntroCompany,
  passages: readonly IntroPassage[],
  createMessage: CreateMessage,
  /** True once there's no time for another draft: the current one is then treated as the last. */
  outOfTime: () => boolean = () => false,
): Promise<IntroResult> {
  const sent = passagesWithinCap(passages);
  const result: IntroResult = { status: "rejected", sentences: [], problems: [], attempts: 0, inputTokens: 0, outputTokens: 0, costUsd: 0 };
  if (sent.length === 0) return { ...result, problems: ["No passages to write from."] };

  const ask = async (params: Parameters<CreateMessage>[0], model: string): Promise<Message> => {
    const message = await createMessage(params);
    const u = message.usage;
    result.inputTokens += u.input_tokens + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0);
    result.outputTokens += u.output_tokens;
    result.costUsd += replyCost(u, model);
    return message;
  };

  let rejected: { text: string; problems: string[] } | undefined;
  while (result.attempts < MAX_ATTEMPTS) {
    const reply = parseAnswer(await ask(buildIntroRequest(company, sent, rejected), INTRO_MODEL), sent);
    result.attempts++;
    if (reply.status === "declined") return { ...result, sentences: [], problems: [...result.problems, "Claude declined to write it."] };
    result.sentences = toSentences(reply.segments);
    const last = result.attempts === MAX_ATTEMPTS || outOfTime();

    let problems = introProblems(result.sentences);
    if (reply.status === "truncated") problems.push({ sentence: null, text: "The reply was cut off; write a shorter paragraph." });
    // The paid check only when the free ones pass, or when it's the last chance to find a bad sentence.
    if (result.sentences.length > 0 && (problems.length === 0 || last)) {
      problems = [...problems, ...parseCheck(await ask(buildCheckRequest(result.sentences), CHECK_MODEL), result.sentences)];
    }
    if (problems.length === 0) return { ...result, status: "written" };
    result.problems.push(...problems.map((p) => p.text));
    rejected = { text: reply.text.trim(), problems: problems.map((p) => p.text) };

    if (last && reply.status !== "truncated") {
      // Drop the bad sentences if a real paragraph is left; the first says what the company does, so it must stand.
      const bad = new Set(problems.map((p) => p.sentence));
      const kept = result.sentences.filter((_, i) => !bad.has(i));
      if (!bad.has(0) && kept.length >= MIN_SENTENCES && countWords(kept) <= MAX_SHOWN_WORDS && !repeats(kept)) return { ...result, sentences: kept, status: "written" };
    }
    if (last) break;
  }
  return result;
}
