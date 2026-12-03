import { z } from 'zod';
import { DEFAULT_MAX_TOKENS } from '../model.js';
import type { Prompt } from '../types.js';

const inputSchema = z.object({
  filePath: z.string().min(1),
  sourceCode: z.string().min(1).describe('The whole file, for context.'),
  usages: z
    .array(
      z.object({
        id: z.string().describe('Opaque identifier to echo back.'),
        line: z.number().int(),
        snippet: z.string().describe('The expression or declaration containing the `any`.'),
      }),
    )
    .min(1),
});

const outputSchema = z.object({
  classifications: z.array(
    z.object({
      id: z.string().describe('The id of the usage this classifies.'),
      classification: z.enum(['legitimate_escape', 'lazy']),
      reason: z.string().describe('One sentence a reviewer can check against the code.'),
      suggestedReplacement: z
        .string()
        .nullable()
        .describe('The type to use instead, for a lazy usage. Null for a legitimate escape.'),
    }),
  ),
});

type Input = z.infer<typeof inputSchema>;
type Output = z.infer<typeof outputSchema>;

const classOf = (output: Output, id: string): string | undefined =>
  output.classifications.find((entry) => entry.id === id)?.classification;

/** Every usage is answered exactly once, and nothing extra is invented. */
const answersExactly = (ids: readonly string[]) => (output: Output): boolean => {
  const returned = output.classifications.map((entry) => entry.id).sort();
  return returned.length === ids.length && [...ids].sort().every((id, index) => returned[index] === id);
};

const parseSource = 'export function parse(data: any) {\n  return JSON.parse(data);\n}\n';
const memoSource =
  'export function memoize<T extends (...args: any[]) => unknown>(fn: T): T {\n  const cache = new Map<string, unknown>();\n  return ((...args: Parameters<T>) => {\n    const key = JSON.stringify(args);\n    if (!cache.has(key)) cache.set(key, fn(...args));\n    return cache.get(key);\n  }) as T;\n}\n';
const mixedSource =
  'type Handler = (...args: any[]) => void;\n\nexport function on(event: string, handler: Handler): void {\n  listeners.set(event, handler);\n}\n\nexport function total(items: any): number {\n  return items.reduce((sum: number, item: { price: number }) => sum + item.price, 0);\n}\n';

export const anyClassification: Prompt<Input, Output> = {
  id: 'types/any-classification',
  version: '2.0.0',
  description: 'Classifies each `any` in a file as a legitimate escape hatch or a lazy one.',
  inputSchema,
  outputSchema,
  systemPrompt: [
    'You classify uses of `any` in TypeScript for a CI check. A blanket ban on `any` is noisy, so the check fails a build only for the lazy ones and lets the legitimate ones through; a developer reads your reason to decide whether they agree.',
    'A use is a legitimate escape when TypeScript has no sound way to say what is meant at that point. The usual cases are generic constraints over arbitrary functions such as `(...args: any[]) => unknown`, where `unknown[]` would reject valid callers, and boundaries with untyped third-party code. A use is lazy when the code around it shows a precise type was available, or when `unknown` with narrowing would work.',
    'Judge each usage from the file you are given, and answer every usage exactly once using its id. For a lazy use, suggest the type to write instead. Base the reason on something visible in the code, so the developer can verify it.',
  ].join('\n\n'),
  renderUserMessage: (input) =>
    [
      `File: ${input.filePath}`,
      '',
      '<source>',
      input.sourceCode,
      '</source>',
      '',
      'Usages to classify:',
      ...input.usages.map((usage) => `- id ${usage.id}, line ${usage.line}: ${usage.snippet}`),
    ].join('\n'),
  modelConfig: { maxTokens: DEFAULT_MAX_TOKENS, effort: 'low' },
  evalCases: [
    {
      name: 'parameter with an obvious type is lazy',
      input: {
        filePath: 'src/parse.ts',
        sourceCode: parseSource,
        usages: [{ id: 'u1', line: 1, snippet: 'data: any' }],
      },
      reference: {
        classifications: [
          {
            id: 'u1',
            classification: 'lazy',
            reason: '`data` is passed straight to `JSON.parse`, which takes a string.',
            suggestedReplacement: 'string',
          },
        ],
      },
      counterexample: {
        classifications: [
          { id: 'u1', classification: 'legitimate_escape', reason: 'JSON is dynamic.', suggestedReplacement: null },
        ],
      },
      assertions: [
        { name: 'answers each usage once', check: answersExactly(['u1']) },
        { name: 'classifies it as lazy', check: (o) => classOf(o, 'u1') === 'lazy' },
        {
          name: 'suggests a replacement',
          check: (o) => (o.classifications[0]?.suggestedReplacement ?? '') !== '',
        },
      ],
    },
    {
      name: 'generic function constraint is legitimate',
      input: {
        filePath: 'src/memoize.ts',
        sourceCode: memoSource,
        usages: [{ id: 'u1', line: 1, snippet: '(...args: any[]) => unknown' }],
      },
      reference: {
        classifications: [
          {
            id: 'u1',
            classification: 'legitimate_escape',
            reason: 'A constraint over arbitrary functions needs `any[]` parameters; `unknown[]` would reject functions with typed parameters.',
            suggestedReplacement: null,
          },
        ],
      },
      counterexample: {
        classifications: [
          { id: 'u1', classification: 'lazy', reason: 'Uses any.', suggestedReplacement: 'unknown[]' },
        ],
      },
      assertions: [
        { name: 'answers each usage once', check: answersExactly(['u1']) },
        { name: 'classifies it as legitimate', check: (o) => classOf(o, 'u1') === 'legitimate_escape' },
      ],
    },
    {
      name: 'mixed file is judged per usage',
      input: {
        filePath: 'src/events.ts',
        sourceCode: mixedSource,
        usages: [
          { id: 'u1', line: 1, snippet: '(...args: any[]) => void' },
          { id: 'u2', line: 7, snippet: 'items: any' },
        ],
      },
      reference: {
        classifications: [
          {
            id: 'u1',
            classification: 'legitimate_escape',
            reason: 'A handler type that accepts any argument list cannot be written with `unknown[]`.',
            suggestedReplacement: null,
          },
          {
            id: 'u2',
            classification: 'lazy',
            reason: 'The reducer reads `item.price`, so the element type is known.',
            suggestedReplacement: 'ReadonlyArray<{ price: number }>',
          },
        ],
      },
      counterexample: {
        classifications: [
          { id: 'u1', classification: 'lazy', reason: 'Uses any.', suggestedReplacement: 'unknown[]' },
        ],
      },
      assertions: [
        { name: 'answers each usage once', check: answersExactly(['u1', 'u2']) },
        { name: 'handler args are legitimate', check: (o) => classOf(o, 'u1') === 'legitimate_escape' },
        { name: 'items parameter is lazy', check: (o) => classOf(o, 'u2') === 'lazy' },
      ],
    },
  ],
};
