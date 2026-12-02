/**
 * Finding a cited passage inside the original 10-K HTML (decisions
 * 2026-11-30). Our passages are cleaned text; the filing splits the same
 * words across many tags. So the viewer collects the document's text nodes,
 * and these pure functions find a distinctive snippet of the passage across
 * them, ignoring case, spacing and curly-vs-straight quotes.
 */

/** Words used to look a passage up: enough to be distinctive, short enough to stay inside one paragraph. */
export const SNIPPET_WORDS = 14;

/** A distinctive opening snippet: the first paragraph of 8+ words (passages often start with a subheading). */
export function snippetFor(content: string): string {
  const paragraphs = content.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  const chosen = paragraphs.find((p) => p.split(/\s+/).length >= 8) ?? paragraphs[0] ?? "";
  return chosen.split(/\s+/).slice(0, SNIPPET_WORDS).join(" ");
}

const ZERO_WIDTH = /[​‌‍⁠﻿]/;

function normalizeChar(c: string): string {
  if (c === "’" || c === "‘") return "'";
  if (c === "“" || c === "”") return '"';
  if (c === "–" || c === "—") return "-";
  return c.toLowerCase();
}

export function normalizeForSearch(text: string): string {
  // Built as a list and joined once: see `locate` for why the text isn't grown with +=.
  const out: string[] = [];
  let lastWasSpace = true; // true at the start, so leading spaces are dropped
  for (const c of text) {
    if (ZERO_WIDTH.test(c)) continue;
    if (/\s/.test(c)) {
      if (!lastWasSpace) out.push(" ");
      lastWasSpace = true;
    } else {
      out.push(normalizeChar(c));
      lastWasSpace = false;
    }
  }
  if (out.at(-1) === " ") out.pop();
  return out.join("");
}

export interface TextPosition {
  /** Index into the list of text nodes. */
  node: number;
  offset: number;
}

/**
 * Where the snippet starts and ends across the text nodes (end offset is
 * exclusive), or null when it isn't there.
 *
 * Speed (decisions 2026-12-02): a 10-K has about 230,000 characters. The
 * searchable copy is collected in arrays and joined once, and "was the last
 * character a space?" is a variable. The first version grew a string with +=
 * and asked `joined.endsWith(" ")` per character; the engine re-copies a
 * string built that way each time it's read, so it took about 3 seconds.
 */
export function locate(texts: readonly string[], snippet: string): { start: TextPosition; end: TextPosition } | null {
  const target = normalizeForSearch(snippet);
  if (target === "") return null;
  const chars: string[] = [];
  // Where each searchable character came from: text node and offset, kept in two parallel lists.
  const fromNode: number[] = [];
  const fromOffset: number[] = [];
  let lastWasSpace = true;
  const add = (c: string, node: number, offset: number) => {
    chars.push(c);
    fromNode.push(node);
    fromOffset.push(offset);
  };
  texts.forEach((text, node) => {
    for (let offset = 0; offset < text.length; offset++) {
      const c = text[offset]!;
      if (ZERO_WIDTH.test(c)) continue;
      if (/\s/.test(c)) {
        if (!lastWasSpace) add(" ", node, offset);
        lastWasSpace = true;
      } else {
        add(normalizeChar(c), node, offset);
        lastWasSpace = false;
      }
    }
    // Adjacent text nodes often have no space between them in the source; treat a node boundary as a soft space.
    if (!lastWasSpace) {
      add(" ", node, text.length);
      lastWasSpace = true;
    }
  });
  const at = (i: number): TextPosition => ({ node: fromNode[i]!, offset: fromOffset[i]! });
  const endAfter = (i: number): TextPosition => ({ node: fromNode[i]!, offset: fromOffset[i]! + 1 });

  const joined = chars.join("");
  const index = joined.indexOf(target);
  if (index >= 0) return { start: at(index), end: endAfter(index + target.length - 1) };

  // A tag boundary can fall inside a word ("Gross" + "profit" with no space): retry without the soft spaces.
  const tight = target.replace(/ /g, "");
  const keep: number[] = [];
  const compact: string[] = [];
  for (let i = 0; i < chars.length; i++) {
    if (chars[i] === " ") continue;
    compact.push(chars[i]!);
    keep.push(i);
  }
  const k = compact.join("").indexOf(tight);
  if (k < 0) return null;
  return { start: at(keep[k]!), end: endAfter(keep[k + tight.length - 1]!) };
}
