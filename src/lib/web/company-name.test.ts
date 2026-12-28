import { describe, expect, it } from "vitest";
import { displayName, shortName } from "./company-name.ts";

describe("displayName", () => {
  it.each([
    ["COSTCO WHOLESALE CORP /NEW", "COST", "Costco Wholesale Corp"],
    ["TOYOTA MOTOR CORP/", "TM", "Toyota Motor Corp"],
    ["ROYAL BANK OF CANADA", "RY", "Royal Bank of Canada"],
    ["SUN LIFE FINANCIAL INC", "SLF", "Sun Life Financial Inc"],
    ["NIKE, Inc.", "NKE", "Nike, Inc."],
    ["DEERE & CO", "DE", "Deere & Co"],
    ["COCA-COLA CO", "KO", "Coca-Cola Co"],
  ])("writes %s normally", (name, ticker, expected) => {
    expect(displayName(name, ticker)).toBe(expected);
  });

  it.each([
    ["Palantir Technologies Inc.", "PLTR"],
    ["Spotify Technology S.A.", "SPOT"],
    ["eBay Inc", "EBAY"],
    ["Shell plc", "SHEL"],
  ])("leaves %s as it is", (name, ticker) => {
    expect(displayName(name, ticker)).toBe(name);
  });

  it("keeps initials and known spellings in capitals", () => {
    expect(displayName("CVS HEALTH Corp", "CVS")).toBe("CVS Health Corp");
    expect(displayName("BCE INC", "BCE")).toBe("BCE Inc");
    expect(displayName("SAP SE", "SAP")).toBe("SAP SE");
    expect(displayName("JPMORGAN CHASE & CO", "JPM")).toBe("JPMorgan Chase & Co");
    expect(displayName("MITSUBISHI UFJ FINANCIAL GROUP INC", "MUFG")).toBe("Mitsubishi UFJ Financial Group Inc");
    expect(displayName("AT&T INC.", "T")).toBe("AT&T Inc.");
    expect(displayName("3M CO", "MMM")).toBe("3M Co");
  });
});

describe("shortName", () => {
  it("drops the legal ending", () => {
    expect(shortName("FIVE BELOW, INC", "FIVE")).toBe("Five Below");
    expect(shortName("DEERE & CO", "DE")).toBe("Deere");
    expect(shortName("Walmart Inc.", "WMT")).toBe("Walmart");
    expect(shortName("TAIWAN SEMICONDUCTOR MANUFACTURING CO LTD", "TSM")).toBe("Taiwan Semiconductor Manufacturing");
    expect(shortName("ASTRAZENECA PLC", "AZN")).toBe("Astrazeneca");
  });
});
