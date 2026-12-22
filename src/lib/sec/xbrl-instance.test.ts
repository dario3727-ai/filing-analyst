import { describe, expect, it } from "vitest";
import { instanceFileName, parseXbrlInstance } from "./xbrl-instance.ts";

// Shaped like TSMC's real tsm-20251231_htm.xml.
const XML = `<?xml version="1.0" encoding="utf-8"?>
<xbrl xmlns="http://www.xbrl.org/2003/instance">
  <context id="c-1"><entity><identifier scheme="http://www.sec.gov/CIK">0001046179</identifier></entity>
    <period><startDate>2025-01-01</startDate><endDate>2025-12-31</endDate></period></context>
  <context id="c-3"><entity><identifier scheme="http://www.sec.gov/CIK">0001046179</identifier></entity>
    <period><instant>2025-12-31</instant></period></context>
  <context id="c-9"><entity><identifier scheme="http://www.sec.gov/CIK">0001046179</identifier>
    <segment><xbrldi:explicitMember dimension="ifrs-full:GeographicalAreasAxis">country:JP</xbrldi:explicitMember></segment></entity>
    <period><startDate>2025-01-01</startDate><endDate>2025-12-31</endDate></period></context>
  <unit id="twd"><measure>iso4217:TWD</measure></unit>
  <unit id="twdPerShare"><divide><unitNumerator><measure>iso4217:TWD</measure></unitNumerator>
    <unitDenominator><measure>xbrli:shares</measure></unitDenominator></divide></unit>
  <ifrs-full:Revenue contextRef="c-1" decimals="-9" id="f-0" unitRef="twd">3809000000000</ifrs-full:Revenue>
  <ifrs-full:Revenue contextRef="c-1" decimals="-5" id="f-1" unitRef="twd">3809054300000</ifrs-full:Revenue>
  <ifrs-full:Revenue contextRef="c-9" decimals="-5" id="f-2" unitRef="twd">111</ifrs-full:Revenue>
  <ifrs-full:Assets contextRef="c-3" decimals="-5" id="f-3" unitRef="twd">7932842500000</ifrs-full:Assets>
  <ifrs-full:DilutedEarningsLossPerShare contextRef="c-1" decimals="2" id="f-4" unitRef="twdPerShare">-65.47</ifrs-full:DilutedEarningsLossPerShare>
  <ifrs-full:Inventories contextRef="c-3" id="f-5" unitRef="twd" xsi:nil="true"/>
  <ifrs-full:DisclosureOfInventories contextRef="c-1" id="f-6">12 months of text</ifrs-full:DisclosureOfInventories>
  <tsm:SpecialThing contextRef="c-1" decimals="0" id="f-7" unitRef="twd">5</tsm:SpecialThing>
</xbrl>`;
const filing = { accession: "0001046179-26-000100", form: "20-F", filed: "2026-04-16" };

describe("parseXbrlInstance", () => {
  const facts = parseXbrlInstance(XML, filing);

  it("reads whole-company figures with the company-facts file's unit names", () => {
    expect(facts).toEqual([
      { concept: "ifrs-full:Revenue", unit: "TWD", start: "2025-01-01", end: "2025-12-31", value: 3809054300000, ...filing },
      { concept: "ifrs-full:Assets", unit: "TWD", start: null, end: "2025-12-31", value: 7932842500000, ...filing },
      { concept: "ifrs-full:DilutedEarningsLossPerShare", unit: "TWD/shares", start: "2025-01-01", end: "2025-12-31", value: -65.47, ...filing },
    ]);
  });

  it("returns nothing for a file with no figures (Canadian National's 40-F)", () => {
    expect(parseXbrlInstance('<xbrl xmlns="http://www.xbrl.org/2003/instance"></xbrl>', filing)).toEqual([]);
  });
});

describe("instanceFileName", () => {
  it("follows the SEC's naming, and gives null for a non-HTML report", () => {
    expect(instanceFileName("tsm-20251231.htm")).toBe("tsm-20251231_htm.xml");
    expect(instanceFileName("report.txt")).toBeNull();
  });
});
