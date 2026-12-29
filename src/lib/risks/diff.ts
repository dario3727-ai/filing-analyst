/**
 * Word-level diff between two versions of a risk (decisions 2026-11-25).
 * Pure. Classic longest-common-subsequence over words: everything not in
 * the common part was deleted (old) or inserted (new). This is what finds
 * "could require" → "has required" exactly; no AI is involved.
 */

export type DiffOp = { op: "equal" | "delete" | "insert"; text: string };

/**
 * Above this many word pairs (about 2,400 words against 2,400) the texts are matched by whole sentences
 * first and by words only between those, which keeps memory bounded. NVIDIA's regulation risk is 4,000
 * words long (decisions 2026-12-29).
 */
export const MAX_DIFF_CELLS = 6_000_000;

export function tokenize(text: string): string[] {
  return text.split(/\s+/).filter(Boolean);
}

/** Word diff of `a` (old) → `b` (new), with consecutive same-type words merged into one op. */
export function diffWords(a: string, b: string): DiffOp[] {
  const ops: DiffOp[] = [];
  const add: Add = (op, text) => {
    const last = ops.at(-1);
    if (last && last.op === op) last.text += ` ${text}`;
    else ops.push({ op, text });
  };
  const x = tokenize(a);
  const y = tokenize(b);
  if (!align(x, y, add)) alignBySentence(x, y, add);
  return ops;
}

type Add = (op: DiffOp["op"], text: string) => void;

/** Reports the longest common subsequence of `x` and `y` and what lies between, in order; false (and nothing reported) when they are too long. */
function align(x: readonly string[], y: readonly string[], add: Add): boolean {
  // Common start and end are cheap to strip and shrink the table a lot.
  let start = 0;
  while (start < x.length && start < y.length && x[start] === y[start]) start++;
  let endX = x.length;
  let endY = y.length;
  while (endX > start && endY > start && x[endX - 1] === y[endY - 1]) {
    endX--;
    endY--;
  }
  const n = endX - start;
  const m = endY - start;
  if (n * m > MAX_DIFF_CELLS) return false;

  for (let i = 0; i < start; i++) add("equal", x[i]!);
  // lcs[i][j] = length of the LCS of x[start+i..endX) and y[start+j..endY), stored flat.
  const width = m + 1;
  const lcs = new Uint32Array((n + 1) * width);
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      lcs[i * width + j] =
        x[start + i] === y[start + j] ? lcs[(i + 1) * width + j + 1]! + 1 : Math.max(lcs[(i + 1) * width + j]!, lcs[i * width + j + 1]!);
    }
  }
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (x[start + i] === y[start + j]) {
      add("equal", x[start + i]!);
      i++;
      j++;
    } else if (lcs[(i + 1) * width + j]! >= lcs[i * width + j + 1]!) {
      add("delete", x[start + i]!);
      i++;
    } else {
      add("insert", y[start + j]!);
      j++;
    }
  }
  for (; i < n; i++) add("delete", x[start + i]!);
  for (; j < m; j++) add("insert", y[start + j]!);
  for (let k = endX; k < x.length; k++) add("equal", x[k]!);
  return true;
}

/** For long texts: sentences found in both hold the two texts together, and the words between them are compared as usual. */
function alignBySentence(x: readonly string[], y: readonly string[], add: Add): void {
  let before: string[] = [];
  let after: string[] = [];
  const replace = () => {
    if (before.length > 0) add("delete", before.join(" "));
    if (after.length > 0) add("insert", after.join(" "));
  };
  const compareGap = () => {
    const [gapX, gapY] = [before.flatMap(tokenize), after.flatMap(tokenize)];
    // Still too long: this stretch shares no sentence at all, so it is shown as replaced.
    if (!align(gapX, gapY, add)) replace();
    before = [];
    after = [];
  };
  const found = align(sentences(x), sentences(y), (op, sentence) => {
    if (op === "delete") before.push(sentence);
    else if (op === "insert") after.push(sentence);
    else {
      compareGap();
      add("equal", sentence);
    }
  });
  if (!found) {
    before = [...x];
    after = [...y];
    replace();
    return;
  }
  compareGap();
}

/** Words joined back into sentences; one ends at a word with closing punctuation. */
function sentences(words: readonly string[]): string[] {
  const out: string[] = [];
  let current: string[] = [];
  for (const word of words) {
    current.push(word);
    if (/[.;:!?]["”’)]*$/.test(word)) {
      out.push(current.join(" "));
      current = [];
    }
  }
  if (current.length > 0) out.push(current.join(" "));
  return out;
}

export interface DiffStats {
  wordsAdded: number;
  wordsRemoved: number;
  wordsKept: number;
}

export function diffStats(ops: readonly DiffOp[]): DiffStats {
  const count = (op: DiffOp["op"]) => ops.filter((o) => o.op === op).reduce((n, o) => n + tokenize(o.text).length, 0);
  return { wordsAdded: count("insert"), wordsRemoved: count("delete"), wordsKept: count("equal") };
}

export interface Edit {
  before: string;
  after: string;
}

/** Each place the text changed: what it said, what it says now ("could require" → "has required"). */
export function edits(ops: readonly DiffOp[]): Edit[] {
  const out: Edit[] = [];
  let current: Edit | null = null;
  for (const o of ops) {
    if (o.op === "equal") {
      if (current) out.push(current);
      current = null;
    } else {
      current ??= { before: "", after: "" };
      if (o.op === "delete") current.before = current.before ? `${current.before} ${o.text}` : o.text;
      else current.after = current.after ? `${current.after} ${o.text}` : o.text;
    }
  }
  if (current) out.push(current);
  return out;
}

/**
 * The whole text with its changes in place, paragraph by paragraph. The ops hold single-spaced words,
 * so the paragraph breaks come from the two texts that were compared (`a` old, `b` new).
 */
export function redline(ops: readonly DiffOp[], a: string, b: string): DiffOp[][] {
  const oldStarts = paragraphStarts(a);
  const newStarts = paragraphStarts(b);
  const paragraphs: DiffOp[][] = [];
  let current: DiffOp[] = [];
  let i = 0; // next old word
  let j = 0; // next new word
  const only = (op: DiffOp["op"]) => current.length > 0 && current.every((o) => o.op === op);
  for (const { op, text } of ops) {
    for (const word of tokenize(text)) {
      // A paragraph whose first words were reworded starts in both texts; the second start is not another break.
      const starts =
        op === "delete" ? oldStarts.has(i) && (!only("insert") || newStarts.has(j)) : newStarts.has(j) && (!only("delete") || oldStarts.has(i));
      if (starts && current.length > 0) {
        paragraphs.push(current);
        current = [];
      }
      const last = current.at(-1);
      if (last?.op === op) last.text += ` ${word}`;
      else current.push({ op, text: word });
      if (op !== "insert") i++;
      if (op !== "delete") j++;
    }
  }
  if (current.length > 0) paragraphs.push(current);
  return paragraphs;
}

/** The position of each paragraph's first word, counted in words. */
function paragraphStarts(text: string): Set<number> {
  const starts = new Set<number>();
  let count = 0;
  for (const paragraph of text.split(/\n+/)) {
    starts.add(count);
    count += tokenize(paragraph).length;
  }
  return starts;
}

/** True when every change only swaps numbers (years, page or note references): "fiscal 2024" → "fiscal 2025". */
export function onlyNumbersChanged(ops: readonly DiffOp[]): boolean {
  const changed = edits(ops);
  const numeric = (s: string) => tokenize(s).every((w) => /^[($]*[\d.,%]+[)]*[.,;:]?$/.test(w));
  return changed.length > 0 && changed.every((e) => numeric(e.before) && numeric(e.after));
}
