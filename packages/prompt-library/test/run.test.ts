import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { DEFAULT_MODEL, runPrompt, type Prompt } from '../src/index.js';
import { fakeClient } from './helpers.js';

const inputSchema = z.object({ word: z.string().min(1) });
const outputSchema = z.object({ shout: z.string() });

const shout: Prompt<z.infer<typeof inputSchema>, z.infer<typeof outputSchema>> = {
  id: 'test/shout',
  version: '1.0.0',
  description: 'Upper-cases a word.',
  inputSchema,
  outputSchema,
  systemPrompt: 'Upper-case the word.',
  renderUserMessage: (input) => `Word: ${input.word}`,
  modelConfig: { maxTokens: 4000, effort: 'low' },
  evalCases: [],
};

describe('runPrompt request', () => {
  it('sends the current request shape and no sampling parameters', async () => {
    const { client, create } = fakeClient(() => ({ text: '{"shout":"HI"}' }));
    await runPrompt(shout, { word: 'hi' }, { client });

    expect(create).toHaveBeenCalledOnce();
    const request = create.mock.calls[0]?.[0] ?? {};
    expect(request).toMatchObject({
      model: DEFAULT_MODEL,
      max_tokens: 4000,
      system: 'Upper-case the word.',
      messages: [{ role: 'user', content: 'Word: hi' }],
      fallbacks: 'default',
      output_config: { effort: 'low', format: { type: 'json_schema' } },
    });
    // The current API version rejects these on every model.
    for (const removed of ['temperature', 'top_p', 'top_k', 'thinking']) {
      expect(request).not.toHaveProperty(removed);
    }
  });

  it('sends the output schema so decoding is constrained server-side', async () => {
    const { client, create } = fakeClient(() => ({ text: '{"shout":"HI"}' }));
    await runPrompt(shout, { word: 'hi' }, { client });
    const request = create.mock.calls[0]?.[0] as { output_config: { format: { schema: unknown } } };
    expect(request.output_config.format.schema).toMatchObject({
      type: 'object',
      properties: { shout: { type: 'string' } },
      required: ['shout'],
      additionalProperties: false,
    });
  });

  it('prefers an explicit model over the prompt and the default', async () => {
    const { client, create } = fakeClient(() => ({ text: '{"shout":"HI"}' }));
    const result = await runPrompt(shout, { word: 'hi' }, { client, model: 'claude-haiku-5-5' });
    expect(create.mock.calls[0]?.[0]).toMatchObject({ model: 'claude-haiku-5-5' });
    expect(result.requestedModel).toBe('claude-haiku-5-5');
  });

  it('rejects invalid input before spending a request', async () => {
    const { client, create } = fakeClient(() => ({ text: '{"shout":"HI"}' }));
    await expect(runPrompt(shout, { word: '' }, { client })).rejects.toThrow();
    expect(create).not.toHaveBeenCalled();
  });
});

describe('runPrompt outcomes', () => {
  it('returns typed output and usage on success', async () => {
    const { client } = fakeClient(() => ({ text: '{"shout":"HI"}' }));
    const result = await runPrompt(shout, { word: 'hi' }, { client });
    expect(result).toMatchObject({
      status: 'ok',
      output: { shout: 'HI' },
      servedModel: DEFAULT_MODEL,
      usage: { inputTokens: 120, outputTokens: 40, cacheReadInputTokens: 0, cacheCreationInputTokens: 0 },
    });
  });

  it('reports a refusal as refused, without reading the content', async () => {
    const { client } = fakeClient(() => ({ text: 'I cannot help.', stopReason: 'refusal', refusalCategory: 'cyber' }));
    const result = await runPrompt(shout, { word: 'hi' }, { client });
    expect(result).toMatchObject({ status: 'refused', category: 'cyber' });
  });

  it('reports a clipped response as truncated, not as a wrong answer', async () => {
    const { client } = fakeClient(() => ({ text: '{"shout":"H', stopReason: 'max_tokens' }));
    const result = await runPrompt(shout, { word: 'hi' }, { client });
    expect(result.status).toBe('truncated');
  });

  it('reports output that breaks the schema as invalid', async () => {
    const { client } = fakeClient(() => ({ text: '{"whisper":"hi"}' }));
    const result = await runPrompt(shout, { word: 'hi' }, { client });
    expect(result.status).toBe('invalid');
  });

  it('reports a response with no text as invalid', async () => {
    const { client } = fakeClient(() => ({}));
    const result = await runPrompt(shout, { word: 'hi' }, { client });
    expect(result).toMatchObject({ status: 'invalid', detail: 'response contained no text block' });
  });

  it('surfaces the served model when a fallback answered', async () => {
    const { client } = fakeClient(() => ({ text: '{"shout":"HI"}', model: 'claude-opus-5' }));
    const result = await runPrompt(shout, { word: 'hi' }, { client });
    expect(result).toMatchObject({ requestedModel: DEFAULT_MODEL, servedModel: 'claude-opus-5' });
  });

  it('lets transport errors propagate', async () => {
    const { client } = fakeClient(() => new Error('429 rate limited'));
    await expect(runPrompt(shout, { word: 'hi' }, { client })).rejects.toThrow('429');
  });
});
