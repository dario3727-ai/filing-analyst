import { describe, expect, it } from "vitest";
import { clientIp, visitorKey } from "./visitor.ts";

const SECRET = "test-secret-0123456789";

describe("clientIp", () => {
  it("takes the first x-forwarded-for address, then x-real-ip, else unknown", () => {
    expect(clientIp(new Headers({ "x-forwarded-for": "203.0.113.7, 10.0.0.1" }))).toBe("203.0.113.7");
    expect(clientIp(new Headers({ "x-real-ip": "198.51.100.2" }))).toBe("198.51.100.2");
    expect(clientIp(new Headers())).toBe("unknown");
  });
});

describe("visitorKey", () => {
  it("is stable per IP, differs between IPs and secrets, and never contains the IP", () => {
    const a = visitorKey(new Headers({ "x-forwarded-for": "203.0.113.7" }), SECRET);
    expect(a).toMatch(/^[0-9a-f]{16}$/);
    expect(visitorKey(new Headers({ "x-forwarded-for": "203.0.113.7" }), SECRET)).toBe(a);
    expect(visitorKey(new Headers({ "x-forwarded-for": "203.0.113.8" }), SECRET)).not.toBe(a);
    expect(visitorKey(new Headers({ "x-forwarded-for": "203.0.113.7" }), `${SECRET}x`)).not.toBe(a);
    expect(a).not.toContain("203");
  });

  it("refuses a short secret", () => {
    expect(() => visitorKey(new Headers(), "short")).toThrow(/at least 16/);
  });
});
