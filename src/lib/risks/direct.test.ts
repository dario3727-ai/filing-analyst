import type Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it } from "vitest";
import { costUsd, runDirect, totalUsage } from "./direct.ts";

type Message = Anthropic.Messages.Message;
type Params = Anthropic.Messages.MessageCreateParamsNonStreaming;

const params = (n: number): Params => ({ model: "claude-haiku-5-5", max_tokens: 10, messages: [{ role: "user", content: `change ${n}` }] });
const requests = (n: number) => Array.from({ length: n }, (_, i) => ({ custom_id: `r${i}`, params: params(i) }));
const message = (text: string): Message =>
  ({ model: "claude-haiku-5-5", stop_reason: "end_turn", content: [{ type: "text", text }], usage: { input_tokens: 1600, output_tokens: 170 } }) as unknown as Message;

describe("runDirect", () => {
  it("returns every reply by custom_id, at most `concurrency` at a time", async () => {
    let open = 0;
    let most = 0;
    const replies = await runDirect(
      async (p) => {
        most = Math.max(most, ++open);
        await new Promise((r) => setTimeout(r, 2));
        open--;
        return message(String(p.messages[0]!.content));
      },
      requests(20),
      { concurrency: 8 },
    );
    expect(replies.size).toBe(20);
    expect(replies.get("r13")!.content[0]).toMatchObject({ text: "change 13" });
    expect(most).toBe(8);
  });

  it("leaves failed requests out, reports them, and keeps going", async () => {
    const failed: string[] = [];
    const replies = await runDirect(
      async (p) => {
        if (p.messages[0]!.content === "change 2") throw new Error("overloaded");
        return message("ok");
      },
      requests(5),
      { onError: (id) => failed.push(id) },
    );
    expect([...replies.keys()].sort()).toEqual(["r0", "r1", "r3", "r4"]);
    expect(failed).toEqual(["r2"]);
  });

  it("sends nothing past the hard cap, and nothing for no requests", async () => {
    let calls = 0;
    const create = async () => (calls++, message("ok"));
    expect((await runDirect(create, requests(10), { maxRequests: 4 })).size).toBe(4);
    expect(calls).toBe(4);
    expect((await runDirect(create, [])).size).toBe(0);
  });
});

describe("totalUsage and costUsd", () => {
  it("adds up tokens, counting cache tokens as input, and prices them", () => {
    const usage = totalUsage([
      message("a"),
      message("b"),
      { usage: { input_tokens: 100, output_tokens: 10, cache_read_input_tokens: 50, cache_creation_input_tokens: 0 } } as Message,
    ]);
    expect(usage).toEqual({ inputTokens: 3350, outputTokens: 350 });
    // 18 typical summaries with Haiku 5.5: 18 × (1,624 × $0.10 + 171 × $0.50) / 1M ≈ $0.0045, as estimated.
    expect(costUsd({ inputTokens: 18 * 1624, outputTokens: 18 * 171 }, "claude-haiku-5-5")).toBeCloseTo(0.004462, 6);
    expect(costUsd(usage, "some-unknown-model")).toBeNull();
  });
});
