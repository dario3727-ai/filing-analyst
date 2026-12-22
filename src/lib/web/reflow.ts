/**
 * Makes a report laid out like a printed page flow to the panel's width
 * (decisions 2026-12-22). Some 20-Fs only put their text in a block as wide as
 * the paper (TSMC 2024, Sony, Toyota); a style rule narrows it. Others (TSMC
 * 2025, ASML, Diageo) are exported with every printed line pinned to a spot on a fixed-width page, so nothing
 * wraps. Their pages carry a CSS switch (`--position: absolute`); turning it
 * to `static` lets the lines flow, and then lines that belong to one
 * paragraph have to be joined again, which is what `paragraphStarts` decides.
 * Only styles and data attributes are added: the text itself is untouched, so
 * finding a cited passage in it works as before.
 */

export interface PrintedLine {
  /** Distance from the top of the page or table cell, in points. */
  top: number;
  /** Line height in points. */
  height: number;
  text: string;
}

const BULLET = /^\s*(?:[•●▪■○◦‣·–—]|\(?[a-z0-9]{1,3}[.)])(?:\s|$)/i;
/** Below this many characters a block has no full text lines to compare a short one with. */
const FULL_LINE_CHARS = 60;

/**
 * For each printed line, whether it starts a new paragraph (true) or carries on the line before it (false).
 * A new one starts after a gap, at the top of the next column, at a bullet or number, and after a line that
 * stops well short of the block's full width (headings, addresses, centered lines).
 */
export function paragraphStarts(lines: readonly PrintedLine[]): boolean[] {
  const longest = Math.max(0, ...lines.map((l) => l.text.trim().length));
  return lines.map((line, i) => {
    const previous = lines[i - 1];
    if (!previous) return true;
    const gap = line.top - previous.top;
    if (Math.abs(gap) < 0.3 * line.height) return false; // same printed row
    if (gap < 0 || gap > 1.45 * Math.max(line.height, previous.height)) return true;
    if (BULLET.test(line.text)) return true;
    return longest >= FULL_LINE_CHARS && previous.text.trim().length < 0.6 * longest;
  });
}

// The first rule: at the report's top or bottom, scrolling stops there instead of moving on to the page behind it.
const STYLE = `
html{overscroll-behavior:contain}
div,hr{max-width:100%!important}
div[style*="width"]{box-sizing:border-box!important}
img{max-width:100%!important;height:auto!important}
[data-flow=page]{--position:static!important;--justify:auto!important;display:flex!important;flex-direction:column;content-visibility:visible!important;width:auto!important;height:auto!important;margin:0!important;padding:12px 8px!important;border:0!important;border-bottom:1px solid #ccc!important;overflow:visible!important}
[data-flow=page]>*{max-width:100%}
[data-flow=page] div{width:auto!important;min-width:0!important;max-width:100%}
[data-flow=page] span{white-space:normal!important}
[data-flow=footer]{order:1;margin-top:12px}
[data-flow=anchor]{position:static!important;display:inline!important}
[data-flow=line],[data-flow=start],[data-flow=number]{display:inline!important;line-height:1.35!important;text-align:left!important}
[data-flow=start]::before{content:"";display:block;height:8px}
td [data-flow=start]::before{height:0}
[data-flow]:not([data-tight]):is([data-flow=line],[data-flow=start])::after{content:" ";font-size:10pt}
td:has([data-flow=number]){text-align:right!important}
[data-flow=marker]{margin-right:.5em}
`;

const styleOf = (e: Element) => e.getAttribute("style") ?? "";
/** A length in points from an inline style: "top:45pt" → 45. */
function points(style: string, property: string): number | undefined {
  const match = new RegExp(`(?:^|;)\\s*${property}:\\s*(-?[\\d.]+)pt`).exec(style);
  return match ? Number(match[1]) : undefined;
}
/** A table cell holding only a figure: it stays right-aligned, as its column was. */
const FIGURE = /^[\s$€£¥()\d.,%*—–-]+$/;

/** Changes a loaded report in place, before anything is highlighted in it. Reports that already flow only get their images fitted. */
export function flowToWidth(doc: Document): void {
  const style = doc.createElement("style");
  style.textContent = STYLE;
  (doc.head ?? doc.documentElement).append(style);

  const pages = Array.from(doc.querySelectorAll('div[style*="--position"]')).filter((e) => /--position:\s*absolute/.test(styleOf(e)));
  for (const page of pages) {
    page.setAttribute("data-flow", "page");
    // The page number is stored before the page's text but printed at the bottom.
    for (const child of Array.from(page.children)) if ((points(styleOf(child), "top") ?? 0) > 700) child.setAttribute("data-flow", "footer");
    // Lines are pinned <div>s directly holding <span>s; those sharing a parent are one block of text.
    const blocks = new Map<Element, Element[]>();
    for (const div of Array.from(page.querySelectorAll('div[style*="position"]'))) {
      if (div.childElementCount === 0 && !div.textContent) div.setAttribute("data-flow", "anchor");
      else if (div.parentElement && div.firstElementChild?.tagName === "SPAN" && !div.querySelector("table, img, div")) {
        const block = blocks.get(div.parentElement);
        if (block) block.push(div);
        else blocks.set(div.parentElement, [div]);
      }
    }
    for (const [parent, divs] of blocks) {
      const starts = paragraphStarts(
        divs.map((d) => ({ top: points(styleOf(d), "top") ?? 0, height: points(styleOf(d), "line-height") ?? 10, text: d.textContent ?? "" })),
      );
      const figure = parent.closest("td") !== null && FIGURE.test(parent.textContent ?? "");
      divs.forEach((d, i) => {
        const text = d.textContent ?? "";
        d.setAttribute("data-flow", figure ? "number" : starts[i] ? "start" : "line");
        if (/[-\u2010/]$/.test(text)) d.setAttribute("data-tight", ""); // a word split at its hyphen: no space
        const first = d.firstElementChild;
        if (first && d.childElementCount > 1 && (first.textContent ?? "").trim().length <= 4) first.setAttribute("data-flow", "marker");
      });
    }
  }
}
