import type { z } from 'zod';

/** Depth of reasoning requested from the model. Sent as `output_config.effort`. */
export type Effort = 'low' | 'medium' | 'high' | 'xhigh' | 'max';

/** One independently reported property of an output. */
export type Assertion<TOutput> = {
  readonly name: string;
  readonly check: (output: TOutput) => boolean;
};

export type EvalCase<TInput, TOutput> = {
  readonly name: string;
  readonly input: TInput;
  /**
   * A hand-written output that satisfies every assertion. It exists to prove
   * the assertions accept a correct answer; live runs are never compared to it.
   */
  readonly reference: TOutput;
  /**
   * A plausible but wrong output. At least one assertion must reject it,
   * which proves the assertions are not too lenient.
   */
  readonly counterexample: TOutput;
  readonly assertions: ReadonlyArray<Assertion<TOutput>>;
};

export type ModelConfig = {
  /** Overrides DEFAULT_MODEL for this prompt only. */
  readonly model?: string;
  /**
   * Upper bound on the response. Thinking counts toward it on current models,
   * so this is sized well above the visible output.
   */
  readonly maxTokens: number;
  readonly effort: Effort;
};

export type Prompt<TInput, TOutput> = {
  readonly id: string;
  readonly version: string;
  readonly description: string;
  readonly inputSchema: z.ZodType<TInput>;
  readonly outputSchema: z.ZodType<TOutput>;
  readonly systemPrompt: string;
  readonly renderUserMessage: (input: TInput) => string;
  readonly modelConfig: ModelConfig;
  readonly evalCases: ReadonlyArray<EvalCase<TInput, TOutput>>;
};
