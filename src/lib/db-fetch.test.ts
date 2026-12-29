import { describe, expect, it } from "vitest";
import { createFakeClock } from "../../tests/fake-clock";
import { createDbFetch } from "./db-fetch.ts";

const ROWS = "https://x.supabase.co/rest/v1/financial_facts";
const upsert = { method: "POST", headers: { Prefer: "resolution=merge-duplicates,count=exact" }, body: "[]" };

/** Plays back outcomes; "silent" never answers, until the request is given up. */
function setup(script: ("silent" | "drop" | "ok")[], timeoutMs = 5) {
  let sent = 0;
  const clock = createFakeClock();
  const fetchFn: typeof fetch = async (_input, init) => {
    const next = script[sent++];
    if (next === "ok") return new Response("[]");
    if (next === "drop") throw new TypeError("fetch failed");
    return new Promise((_resolve, reject) => init!.signal!.addEventListener("abort", () => reject(init!.signal!.reason as Error)));
  };
  return { send: createDbFetch({ fetchFn, clock, timeoutMs }), clock, sent: () => sent };
}

describe("createDbFetch", () => {
  it("gives up on a silent upsert and sends it again", async () => {
    const s = setup(["silent", "ok"]);
    expect((await s.send(ROWS, upsert)).ok).toBe(true);
    expect(s.sent()).toBe(2);
  });

  it("repeats reads and updates after a dropped connection, with growing waits, then reports it", async () => {
    const read = setup(["drop", "drop", "ok"]);
    expect((await read.send(ROWS)).ok).toBe(true);
    expect(read.clock.sleeps).toEqual([1000, 2000]);

    const update = setup(["drop", "drop", "drop", "ok"]);
    await expect(update.send(ROWS, { method: "PATCH" })).rejects.toThrow("fetch failed");
    expect(update.sent()).toBe(3);
  });

  it("saves a file again after a silent try", async () => {
    const s = setup(["silent", "ok"]);
    expect((await s.send("https://x.supabase.co/storage/v1/object/raw-filings/TSLA/2025.htm", { method: "POST", body: "x" })).ok).toBe(true);
    expect(s.sent()).toBe(2);
  });

  it("never sends a plain insert twice, but doesn't wait forever for it either", async () => {
    const s = setup(["silent", "ok"]);
    await expect(s.send(ROWS, { method: "POST", body: "[]" })).rejects.toThrow();
    expect(s.sent()).toBe(1);
  });

  it("doesn't repeat a request its caller cancelled", async () => {
    const s = setup(["silent", "ok"], 1000);
    const cancel = new AbortController();
    const answer = s.send(ROWS, { signal: cancel.signal });
    cancel.abort();
    await expect(answer).rejects.toThrow();
    expect(s.sent()).toBe(1);
  });
});
