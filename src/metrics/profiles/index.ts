/**
 * All sector profiles by id: retail, financial and generic (decisions
 * 2026-12-18). A `sector_profile` with no entry here (e.g. "unprofiled",
 * stored before the generic profile existed) gets undefined; callers fall
 * back to the generic profile with a label.
 */
import type { SectorProfile } from "../types.ts";
import { financialProfile } from "./financial.ts";
import { genericProfile } from "./generic.ts";
import { retailProfile } from "./retail.ts";

const PROFILES: ReadonlyMap<string, SectorProfile> = new Map(
  [retailProfile, financialProfile, genericProfile].map((p) => [p.id, p]),
);

export function getProfile(id: string): SectorProfile | undefined {
  return PROFILES.get(id);
}

export const allProfiles: readonly SectorProfile[] = [...PROFILES.values()];
