import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import type { PromptClient } from './client.js';
import { DEFAULT_MODEL, FALLBACK_BETA } from './model.js';
import type { Prompt } from './types.js';

export type RunUsage = {
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly cacheReadInputTokens: number;
  readonly cacheCreationInputTokens: number;
};

type RunMeta = {
  /** The model the request named. */
  readonly requestedModel: string;
  /** The model that produced the response. Differs if a fallback served it. */
  readonly servedModel: string;
  readonly stopReason: string | null;
  readonly usage: RunUsage;
};

/**
 * Every way a completed request can end. Callers must handle each one:
 * a refusal or a truncated response is not an answer and must not be read as one.
 * Transport failures (auth, rate limit, network) are thrown as the SDK's typed errors.
 */
export type RunResult<TOutput> =
  | (RunMeta & { readonly status: 'ok'; readonly output: TOutput })
  | (RunMeta & { readonly status: 'refused'; readonly category: string | null })
  | (RunMeta & { readonly status: 'truncated' })
  | (RunMeta & { readonly status: 'invalid'; readonly detail: string });

export type RunOptions = {
  readonly client: PromptClient;
  /** Overrides both the prompt's model and DEFAULT_MODEL. */
  readonly model?: string;
};

/**
 * The single model-call path. The CLI tools, the review bot and the live eval
 * all go through here, so the eval measures exactly what ships.
 */
export async function runPrompt<TInput, TOutput>(
  prompt: Prompt<TInput, TOutput>,
  input: TInput,
  options: RunOptions,
): Promise<RunResult<TOutput>> {
  const validInput = prompt.inputSchema.parse(input);
  const requestedModel = options.model ?? prompt.modelConfig.model ?? DEFAULT_MODEL;
  const format = zodOutputFormat(prompt.outputSchema);

  const message = await options.client.beta.messages.create({
    model: requestedModel,
    max_tokens: prompt.modelConfig.maxTokens,
    betas: [FALLBACK_BETA],
    fallbacks: 'default',
    system: prompt.systemPrompt,
    messages: [{ role: 'user', content: prompt.renderUserMessage(validInput) }],
    output_config: {
      effort: prompt.modelConfig.effort,
      // The schema constrains decoding server-side; `format.parse` re-checks it here.
      format,
    },
  });

  const meta: RunMeta = {
    requestedModel,
    servedModel: message.model,
    stopReason: message.stop_reason,
    usage: {
      inputTokens: message.usage.input_tokens,
      outputTokens: message.usage.output_tokens,
      cacheReadInputTokens: message.usage.cache_read_input_tokens ?? 0,
      cacheCreationInputTokens: message.usage.cache_creation_input_tokens ?? 0,
    },
  };

  // Check how the response ended before reading it: a refused or clipped
  // response may not match the schema at all.
  if (message.stop_reason === 'refusal') {
    return { ...meta, status: 'refused', category: message.stop_details?.category ?? null };
  }
  if (message.stop_reason === 'max_tokens') {
    return { ...meta, status: 'truncated' };
  }

  const text = message.content.find((block) => block.type === 'text')?.text;
  if (text === undefined) {
    return { ...meta, status: 'invalid', detail: 'response contained no text block' };
  }
  try {
    return { ...meta, status: 'ok', output: format.parse(text) };
  } catch (error) {
    return { ...meta, status: 'invalid', detail: error instanceof Error ? error.message : String(error) };
  }
}
