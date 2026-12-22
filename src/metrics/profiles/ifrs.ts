/**
 * IFRS tags for the profile inputs (phase 3, decisions 2026-12-21). Most
 * foreign companies report under IFRS, whose XBRL names differ from US
 * GAAP's ("ifrs-full:Revenue", not "us-gaap:Revenues"). The metrics are the
 * same, so each input just gets a second tag list.
 *
 * Tags and their order were compared on 24 IFRS filers' real XBRL (TSMC,
 * Toyota, SAP, Shell, HSBC, AstraZeneca, Royal Bank, Unilever...). Left out on
 * purpose, so the figure is "not applicable" rather than wrong:
 *  - CashFlowsFromUsedInOperations: usually cash before tax and interest
 *    (AstraZeneca $18.7B against $14.6B of operating cash flow).
 *  - PurchaseOfIntangibleAssets alone: only part of capital spending (Toyota).
 *  - RawMaterialsAndConsumablesUsed: only part of cost of sales.
 */
import type { InputDef, TagOption } from "../types.ts";

const ifrs = (name: string, more: Omit<TagOption, "tag"> = {}): TagOption => ({ tag: `ifrs-full:${name}`, ...more });

const IFRS_TAGS: Readonly<Record<string, readonly TagOption[]>> = {
  // Manulife tags only its fee income as revenue (C$8B, against C$27B of insurance revenue).
  revenue: [
    ifrs("Revenue", { mustCover: "ifrs-full:InsuranceRevenue" }),
    ifrs("RevenueFromContractsWithCustomers", { mustCover: "ifrs-full:InsuranceRevenue" }), // BCE, Suncor, TotalEnergies; only a part where Revenue exists (Spotify)
    ifrs("RevenueFromSaleOfGoods", { note: "Revenue is sales of goods only; other revenue isn't included" }), // Novartis, Sanofi
    ifrs("RevenueAndOperatingIncome", { note: "Revenue is the company's total operating income" }), // HSBC
  ],
  cost_of_sales: [ifrs("CostOfSales")],
  sga: [ifrs("SellingGeneralAndAdministrativeExpense"), ifrs("DistributionAndAdministrativeExpense")], // BP
  research_and_development: [ifrs("ResearchAndDevelopmentExpense")],
  operating_income: [ifrs("ProfitLossFromOperatingActivities")],
  net_income: [
    ifrs("ProfitLossAttributableToOwnersOfParent"),
    ifrs("ProfitLossAttributableToOrdinaryEquityHoldersOfParentEntity", { note: "Net income is the part belonging to ordinary shareholders" }), // HSBC, BCE, Diageo
    ifrs("ProfitLoss", { note: "Net income is the whole group's, including any noncontrolling interests" }),
  ],
  eps_diluted: [
    ifrs("DilutedEarningsLossPerShare"),
    ifrs("BasicAndDilutedEarningsLossPerShare"),
    ifrs("DilutedEarningsLossPerShareFromContinuingOperations", { note: "Earnings per share is from continuing operations" }), // Shell
  ],
  operating_cash_flow: [ifrs("CashFlowsFromUsedInOperatingActivities")],
  capex: [
    ifrs("PurchaseOfPropertyPlantAndEquipmentClassifiedAsInvestingActivities"),
    ifrs("PurchaseOfPropertyPlantAndEquipmentIntangibleAssetsOtherThanGoodwillInvestmentPropertyAndOtherNoncurrentAssets", {
      note: "Capital expenditures include intangible assets",
    }), // SAP, Rio Tinto, Sony, BP, Sanofi
  ],
  buybacks: [ifrs("PaymentsToAcquireOrRedeemEntitysShares")],
  dividends: [
    ifrs("DividendsPaidToEquityHoldersOfParentClassifiedAsFinancingActivities"),
    ifrs("DividendsPaidClassifiedAsFinancingActivities"),
    ifrs("DividendsPaidOrdinaryShares"), // Royal Bank
  ],
  cash: [ifrs("CashAndCashEquivalents"), ifrs("Cash", { note: "Cash only; cash equivalents aren't included" })], // BCE
  inventory: [ifrs("Inventories")],
  receivables: [
    ifrs("CurrentTradeReceivables"),
    ifrs("TradeAndOtherCurrentReceivables", { note: "Receivables include amounts not owed by customers" }),
  ],
  current_assets: [ifrs("CurrentAssets")],
  current_liabilities: [ifrs("CurrentLiabilities")],
  total_assets: [ifrs("Assets")],
  total_liabilities: [ifrs("Liabilities")],
  equity: [ifrs("EquityAttributableToOwnersOfParent"), ifrs("Equity", { note: "Equity includes any noncontrolling interests" })],
  // TSMC's LongtermBorrowings leaves out its bonds (TWD 32B against 927B).
  long_term_debt: [ifrs("LongtermBorrowings", { mustCover: "ifrs-full:NoncurrentPortionOfNoncurrentBondsIssued" })],
};

/** Adds each input's IFRS tags after its US GAAP ones (inputs that already have them are left alone). */
export function withIfrs(inputs: readonly InputDef[]): InputDef[] {
  return inputs.map((input) =>
    input.tags.some((t) => t.tag.startsWith("ifrs-full:")) ? input : { ...input, tags: [...input.tags, ...(IFRS_TAGS[input.id] ?? [])] },
  );
}
