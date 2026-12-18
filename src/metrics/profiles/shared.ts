/**
 * Formula and wording helpers shared by the sector profiles. Formulas never
 * divide by zero: a non-positive denominator gives "not applicable" with a
 * reason.
 */
import type { MetricResult } from "../types.ts";

export const usGaap = (name: string, note?: string) => (note ? { tag: `us-gaap:${name}`, note } : { tag: `us-gaap:${name}` });

export const na = (reason: string): MetricResult => ({ notApplicable: reason });

/** a ÷ b, or "not applicable" when b isn't positive. */
export function divide(a: number, b: number, what: string): MetricResult {
  return b > 0 ? { value: a / b } : na(`${what} is zero or negative`);
}

/** (now − before) ÷ before; growth from a zero or negative base isn't meaningful. */
export function growth(now: number, before: number, what: string): MetricResult {
  return before > 0 ? { value: (now - before) / before } : na(`Prior-year ${what} is zero or negative`);
}

export function get(v: Readonly<Record<string, number>>, key: string): number {
  const value = v[key];
  // The engine only calls compute once every required value exists; this guards misuse.
  if (value === undefined) throw new Error(`Formula called without "${key}"`);
  return value;
}

/** +12.3% */
export const pct = (x: number) => `${x >= 0 ? "+" : "−"}${Math.abs(x * 100).toFixed(1)}%`;
/** +2.0 pts */
export const pts = (x: number) => `${x >= 0 ? "+" : "−"}${Math.abs(x * 100).toFixed(1)} pts`;
/** 24.5% (a level, not a change) */
export const share = (x: number) => `${x < 0 ? "−" : ""}${Math.abs(x * 100).toFixed(1)}%`;
