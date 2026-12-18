/**
 * Financial profile (decisions 2026-12-18): banks, lenders, brokers and
 * insurers (SIC 6000–6411). Their balance sheets have no current/non-current
 * split, "revenue" is mostly interest and fees, and operating cash flow moves
 * with lending and deposits rather than profit quality (JPMorgan fired the
 * generic cash-flow flags in 7 of 9 years). So this is the generic profile cut
 * down to what means the same for them, with no red flags yet.
 * Net interest margin, efficiency ratio, capital ratios and an insurer's
 * combined ratio need their own inputs and come later.
 */
import type { SectorProfile } from "../types.ts";
import { genericProfile } from "./generic.ts";

const METRICS = ["revenue_growth", "net_margin", "eps_diluted_growth", "return_on_assets", "return_on_equity", "liabilities_to_assets"];
const INPUTS = ["revenue", "net_income", "eps_diluted", "buybacks", "dividends", "cash", "total_assets", "total_liabilities", "equity"];

export const financialProfile: SectorProfile = {
  id: "financial",
  label: "Financial (basic)",
  inputs: genericProfile.inputs.filter((i) => INPUTS.includes(i.id)),
  metrics: genericProfile.metrics.filter((m) => METRICS.includes(m.id)),
  redFlags: [],
};
