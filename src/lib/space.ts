/**
 * How full Supabase is (decisions 2026-12-20): the website stops storing new
 * things at 90% of the database or of file storage, so it never hits the
 * plan's limit, where writes would fail halfway.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

export interface SpaceUsed {
  databaseBytes: number;
  storageBytes: number;
}
export interface SpaceLimits {
  databaseLimitBytes: number;
  storageLimitBytes: number;
}

/** New downloads stop at this share of either limit. */
export const FULL_AT = 0.9;

export function isNearlyFull(used: SpaceUsed, limits: SpaceLimits): boolean {
  return used.databaseBytes >= FULL_AT * limits.databaseLimitBytes || used.storageBytes >= FULL_AT * limits.storageLimitBytes;
}

/** Asks the database (function space_used(); secret key only). */
export async function readSpaceUsed(db: SupabaseClient): Promise<SpaceUsed> {
  const { data, error } = await db.rpc("space_used");
  if (error) throw new Error(`Reading space used failed: ${error.message}`);
  const row = (data as { database_bytes: number | string; storage_bytes: number | string }[] | null)?.[0];
  if (!row) throw new Error("Reading space used returned nothing");
  return { databaseBytes: Number(row.database_bytes), storageBytes: Number(row.storage_bytes) };
}
