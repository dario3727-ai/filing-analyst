/**
 * A visitor key for per-visitor load caps (decisions 2026-12-18), without
 * accounts and without storing IP addresses: an HMAC of the visitor's IP with
 * a server secret (VISITOR_HASH_SECRET). The same IP gives the same key, so
 * loads can be counted per visitor; without the secret, the key can't be
 * turned back into an IP (a plain hash could: there are only about 4 billion
 * IPv4 addresses to try).
 *
 * The IP comes from x-forwarded-for, which the hosting platform (Vercel) sets
 * itself; on a host that passes the visitor's own header through, it could be
 * faked, so the site-wide daily cap is the real backstop.
 */
import { createHmac } from "node:crypto";

/** The visitor's IP as the platform reports it; "unknown" when there's none (e.g. local development). */
export function clientIp(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  if (forwarded) return forwarded;
  return headers.get("x-real-ip")?.trim() || "unknown";
}

/** 16 hex characters: plenty to tell visitors apart, nothing to identify them. */
export function visitorKey(headers: Headers, secret: string): string {
  if (secret.length < 16) throw new Error("VISITOR_HASH_SECRET must be at least 16 characters");
  return createHmac("sha256", secret).update(clientIp(headers)).digest("hex").slice(0, 16);
}
