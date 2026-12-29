/**
 * The fetch behind the server's Supabase client (decisions 2026-12-29). A
 * connection can die without an error; plain fetch then waits five minutes.
 * This one gives up on a silent request, and sends it again when a second copy
 * does no harm: reading, updating, deleting, and inserts that replace the same
 * rows (upserts). So is saving a file: one that did arrive is answered with
 * "already exists", which counts as saved. A plain insert is never repeated:
 * the first may have arrived.
 */
import { systemClock, type Clock } from "./sec/rate-limiter.ts";

export const DB_TIMEOUT_MS = 30_000;
/** File storage: whole annual reports, on a possibly slow line. */
export const STORAGE_TIMEOUT_MS = 60_000;
/** Attempts after the first. */
const RETRIES = 2;
const WAIT_MS = 1000;

export interface DbFetchOptions {
  fetchFn?: typeof fetch;
  clock?: Clock;
  timeoutMs?: number;
}

export function isRepeatable(method: string, headers: Headers): boolean {
  if (method !== "POST") return true;
  return (headers.get("prefer") ?? "").includes("resolution=merge-duplicates");
}

export function createDbFetch({ fetchFn = fetch, clock = systemClock, timeoutMs }: DbFetchOptions = {}): typeof fetch {
  return async (input, init) => {
    const url = input instanceof Request ? input.url : String(input);
    const storage = new URL(url).pathname.startsWith("/storage/");
    const limit = timeoutMs ?? (storage ? STORAGE_TIMEOUT_MS : DB_TIMEOUT_MS);
    const method = (init?.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase();
    const retries = storage || isRepeatable(method, new Headers(init?.headers)) ? RETRIES : 0;

    for (let attempt = 0; ; attempt++) {
      const timeout = AbortSignal.timeout(limit);
      try {
        return await fetchFn(input, { ...init, signal: init?.signal ? AbortSignal.any([init.signal, timeout]) : timeout });
      } catch (error) {
        // The caller cancelled it, or it was tried often enough.
        if (init?.signal?.aborted || attempt >= retries) throw error;
      }
      await clock.sleep(WAIT_MS * 2 ** attempt);
    }
  };
}
