import { z } from 'zod';

export type EvalCase<TInput, TOutput> = {
  readonly name: string;
  readonly input: TInput;
  readonly assertions: ReadonlyArray<(output: TOutput) => boolean | Promise<boolean>>;
};

export type Prompt<TInput, TOutput> = {
  readonly id: string;
  readonly version: string;
  readonly description: string;
  readonly inputSchema: z.ZodSchema<TInput>;
  readonly outputSchema: z.ZodSchema<TOutput>;
  readonly systemPrompt: string;
  readonly renderUserMessage: (input: TInput) => string;
  readonly modelConfig: {
    readonly model: string;
    readonly maxTokens: number;
    readonly temperature: number;
  };
  readonly evalCases: ReadonlyArray<EvalCase<TInput, TOutput>>;
};
