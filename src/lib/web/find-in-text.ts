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
  let out = "";
  for (const c of text) {
    if (ZERO_WIDTH.test(c)) continue;
    if (/\s/.test(c)) {
      if (out !== "" && !out.endsWith(" ")) out += " ";
    } else out += normalizeChar(c);
  }
  return out.trim();
}

export interface TextPosition {
  /** Index into the list of text nodes. */
  node: number;
  offset: number;
}

/**
 * Where the snippet starts and ends across the text nodes (end offset is
 * exclusive), or null when it isn't there.
 */
export function locate(texts: readonly string[], snippet: string): { start: TextPosition; end: TextPosition } | null {
  const target = normalizeForSearch(snippet);
  if (target === "") return null;
  let joined = "";
  const map: TextPosition[] = [];
  texts.forEach((text, node) => {
    for (let offset = 0; offset < text.length; offset++) {
      const c = text[offset]!;
      if (ZERO_WIDTH.test(c)) continue;
      if (/\s/.test(c)) {
        if (joined !== "" && !joined.endsWith(" ")) {
          joined += " ";
          map.push({ node, offset });
        }
      } else {
        joined += normalizeChar(c);
        map.push({ node, offset });
      }
    }
    // Adjacent text nodes often have no space between them in the source; treat a node boundary as a soft space.
    if (joined !== "" && !joined.endsWith(" ")) {
      joined += " ";
      map.push({ node, offset: text.length });
    }
  });
  const index = joined.indexOf(target);
  // A tag boundary can fall inside a word ("Gross" + "profit" with no space): retry without the soft spaces.
  if (index < 0) {
    const tight = target.replace(/ /g, "");
    const keep: number[] = [];
    let compact = "";
    for (let i = 0; i < joined.length; i++) {
      if (joined[i] === " ") continue;
      compact += joined[i];
      keep.push(i);
    }
    const k = compact.indexOf(tight);
    if (k < 0) return null;
    const startAt = keep[k]!;
    const endAt = keep[k + tight.length - 1]!;
    return { start: map[startAt]!, end: { node: map[endAt]!.node, offset: map[endAt]!.offset + 1 } };
  }
  const last = map[index + target.length - 1]!;
  return { start: map[index]!, end: { node: last.node, offset: last.offset + 1 } };
}
