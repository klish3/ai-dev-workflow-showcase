import { vi } from 'vitest';
import type { PromptClient } from '../src/client.js';

export type FakeResponse = {
  text?: string;
  stopReason?: string;
  model?: string;
  refusalCategory?: string;
};

/**
 * A stand-in for the SDK client. `create` records the request it was given,
 * which is what the tests assert on, and replies with a canned message.
 */
export function fakeClient(respond: (callIndex: number) => FakeResponse | Error) {
  const create = vi.fn((params: Record<string, unknown>) => {
    const reply = respond(create.mock.calls.length - 1);
    if (reply instanceof Error) return Promise.reject(reply);
    return Promise.resolve({
      model: reply.model ?? params['model'],
      stop_reason: reply.stopReason ?? 'end_turn',
      stop_details:
        reply.stopReason === 'refusal'
          ? { type: 'refusal', category: reply.refusalCategory ?? null, explanation: null }
          : null,
      content: reply.text === undefined ? [] : [{ type: 'text', text: reply.text }],
      usage: {
        input_tokens: 120,
        output_tokens: 40,
        cache_read_input_tokens: null,
        cache_creation_input_tokens: null,
      },
    });
  });
  const client = { beta: { messages: { create } } } as unknown as PromptClient;
  return { client, create };
}
