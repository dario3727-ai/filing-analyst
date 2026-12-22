/**
 * Summaries through normal Claude calls instead of a Message Batch
 * (decisions 2026-12-20): the website can't wait minutes for a batch, so a
 * visitor's comparison sends its requests directly, a few at a time. Same
 * requests and replies as the batch (summarize.ts), so the pipeline doesn't
 * change. Normal calls cost twice the batch price; at about 18 summaries a
 * comparison that is still under a cent with Haiku.
 *
 * The actual cost comes from each reply's token usage × the model's price.
 */
import type Anthropic from "@anthropic-ai/sdk";

type Params = Anthropic.Messages.MessageCreateParamsNonStreaming;
type Message = Anthropic.Messages.Message;

/** Requests sent at once; Haiku answers each in a few seconds. */
export const DIRECT_CONCURRENCY = 8;
/** Hard cap per call (CLAUDE.md: hard caps on loops). The largest comparison so far needed 94 (Alibaba); 80 took 21 s, so 120 fits the route's 60 s. */
export const MAX_DIRECT_REQUESTS = 120;

export interface DirectOptions {
  concurrency?: number;
  maxRequests?: number;
  /** Called with each failed request's error, for the server log. */
  onError?: (customId: string, error: unknown) => void;
}

/**
 * Sends each request as a normal Messages call and returns the replies by
 * custom_id, like runBatch. A failed request is left out (the pipeline stores
 * that change without a summary and the next run retries it). Requests past
 * the cap are left out the same way.
 */
export async function runDirect(
  create: (params: Params) => Promise<Message>,
  requests: readonly { custom_id: string; params: Params }[],
  options: DirectOptions = {},
): Promise<Map<string, Message>> {
  const queue = requests.slice(0, options.maxRequests ?? MAX_DIRECT_REQUESTS);
  const messages = new Map<string, Message>();
  let next = 0;
  const worker = async () => {
    while (next < queue.length) {
      const request = queue[next++]!;
      try {
        messages.set(request.custom_id, await create(request.params));
      } catch (error) {
        options.onError?.(request.custom_id, error);
      }
    }
  };
  const workers = Math.max(1, Math.min(options.concurrency ?? DIRECT_CONCURRENCY, queue.length));
  await Promise.all(Array.from({ length: workers }, worker));
  return messages;
}

/** Normal (not batch) prices in dollars per million tokens, prompts under 100K tokens. */
export const PRICES_PER_MTOK: Record<string, { input: number; output: number }> = {
  "claude-haiku-5-5": { input: 0.1, output: 0.5 },
  "claude-sonnet-5-5": { input: 2, output: 10 },
};

export interface TokenUsage {
  inputTokens: number;
  outputTokens: number;
}

/** Adds up the replies' usage (cache reads and writes count as input, which overstates slightly, never understates). */
export function totalUsage(messages: Iterable<Pick<Message, "usage">>): TokenUsage {
  const total = { inputTokens: 0, outputTokens: 0 };
  for (const m of messages) {
    if (!m.usage) continue;
    total.inputTokens += m.usage.input_tokens + (m.usage.cache_creation_input_tokens ?? 0) + (m.usage.cache_read_input_tokens ?? 0);
    total.outputTokens += m.usage.output_tokens;
  }
  return total;
}

/** Dollars for this usage, or null for a model without a known price. */
export function costUsd(usage: TokenUsage, model: string): number | null {
  const price = PRICES_PER_MTOK[model];
  if (!price) return null;
  return (usage.inputTokens * price.input + usage.outputTokens * price.output) / 1e6;
}
