/**
 * Which sector profile a company uses, from its SEC industry (SIC) code
 * (decisions 2026-11-24 and 2026-12-18):
 *  - 5200–5999 retail trade → "retail"
 *  - 6000–6411 banks, lenders, brokers and insurers → "financial" (a reduced
 *    generic profile: no current/non-current balance sheet, cash flow that
 *    moves with lending)
 *  - everything else → "generic"
 */
export type SectorProfile = "retail" | "financial" | "generic";

function sicNumber(sic: string | null): number | undefined {
  return sic !== null && /^\d{4}$/.test(sic) ? Number(sic) : undefined;
}

export function sectorProfileForSic(sic: string | null): SectorProfile {
  const code = sicNumber(sic);
  if (code === undefined) return "generic";
  if (code >= 5200 && code <= 5999) return "retail";
  if (code >= 6000 && code <= 6411) return "financial";
  return "generic";
}

/** What the profile leaves out for this kind of company, shown above its ratios; null when nothing. */
export function sectorCaveat(sic: string | null): string | null {
  const code = sicNumber(sic);
  if (code === undefined) return null;
  if (code >= 6000 && code <= 6411) {
    return "Banks, lenders and insurers get only the ratios that mean the same for them. Net interest margin, efficiency, capital ratios and an insurer's combined ratio aren't computed yet, and no red-flag rules apply yet.";
  }
  if (code === 6798) {
    return "For a REIT, net income is reduced by property depreciation, so the usual REIT earnings measure (funds from operations) would be higher; it isn't computed yet.";
  }
  return null;
}
