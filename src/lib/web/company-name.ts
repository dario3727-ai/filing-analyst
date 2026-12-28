/**
 * Company names as people write them. The SEC lists many in capitals, some
 * with a filing suffix ("COSTCO WHOLESALE CORP /NEW"). Pure, and only for the
 * screen: the stored name stays as the SEC has it.
 */

/** Words whose capitals no rule can guess. */
const SPELLED: Record<string, string> = {
  JPMORGAN: "JPMorgan",
  NVIDIA: "NVIDIA",
  UFJ: "UFJ",
  ETF: "ETF",
  USA: "USA",
  REIT: "REIT",
  LTD: "Ltd",
};
/** Short words written in lower case inside a name. */
const SMALL = new Set(["OF", "AND", "THE", "FOR", "IN"]);
/** Two-letter words that aren't initials. */
const CO = "CO";

function word(part: string, index: number, ticker: string): string {
  // Mixed case ("eBay", "Inc.") is already how the company writes it; "S&P" and "3M" aren't words.
  if (!/^[A-Z]+$/.test(part)) return part;
  if (SPELLED[part]) return SPELLED[part];
  if (index > 0 && SMALL.has(part)) return part.toLowerCase();
  const initials = part !== CO && (part.length <= 2 || !/[AEIOUY]/.test(part) || (part.length === 3 && part === ticker));
  return initials ? part : part[0] + part.slice(1).toLowerCase();
}

/** "COSTCO WHOLESALE CORP /NEW" → "Costco Wholesale Corp"; "Palantir Technologies Inc." stays. */
export function displayName(name: string, ticker = ""): string {
  const base = name.replace(/\s*\/[A-Z ]*\/?\s*$/, "").trim() || name;
  return base
    .split(" ")
    .map((token, i) =>
      // Letters and the punctuation around them apart, so "INC." and "COCA-COLA" work; "S&P" and "3M" stay whole.
      /[&\d]/.test(token) ? token : token.replace(/[A-Za-z]+/g, (part) => word(part, i, ticker.toUpperCase())),
    )
    .join(" ");
}

const LEGAL = /[\s,]+(?:&\s+)?(?:Incorporated|Inc|Corporation|Corp|Company|Co|Limited|Ltd|LLC|PLC|plc)\.?$/;

/** The name without its legal ending, for a button: "Five Below, Inc" → "Five Below". */
export function shortName(name: string, ticker = ""): string {
  let short = displayName(name, ticker);
  // "… Co Ltd" has two endings.
  for (let i = 0; i < 2; i++) short = short.replace(LEGAL, "") || short;
  return short;
}
