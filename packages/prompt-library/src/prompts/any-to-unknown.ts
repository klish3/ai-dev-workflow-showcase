import { z } from 'zod';
import { DEFAULT_MAX_TOKENS } from '../model.js';
import type { Prompt } from '../types.js';

const inputSchema = z.object({
  sourceCode: z.string().min(1).describe('A TypeScript file that may contain `any`.'),
});

const outputSchema = z.object({
  refactoredSource: z
    .string()
    .describe('The whole file with every `any` replaced. Identical to the input if it had none.'),
  summary: z.string().describe('One or two sentences on what changed, for the pull request description.'),
});

type Input = z.infer<typeof inputSchema>;
type Output = z.infer<typeof outputSchema>;

/** `any` as a type keyword. Good enough for the short, comment-free eval inputs. */
const anyKeyword = /\bany\b/;
const squash = (source: string): string => source.replace(/\s+/g, ' ').trim();

export const anyToUnknown: Prompt<Input, Output> = {
  id: 'refactor/any-to-unknown',
  version: '2.0.0',
  description: 'Rewrites a TypeScript file so no `any` remains, using precise types or `unknown` with narrowing.',
  inputSchema,
  outputSchema,
  systemPrompt: [
    'You remove `any` from TypeScript files in a codebase that compiles under `strict`. The result is committed as-is, so it has to type-check and behave exactly as before.',
    'For each `any`, use the most precise type the surrounding code supports: if a value is passed to `JSON.parse`, it is a string. Where the type really is not knowable at that point, use `unknown` and add the narrowing the code needs to keep compiling. Do not trade one escape hatch for another: no `as` casts to silence the compiler, no `@ts-ignore`.',
    'Return the complete file. Change only what removing `any` requires, and leave names, formatting and behaviour alone. If the file has no `any`, return it unchanged.',
  ].join('\n\n'),
  renderUserMessage: (input) => `File to refactor:\n\n${input.sourceCode}`,
  modelConfig: { maxTokens: DEFAULT_MAX_TOKENS, effort: 'medium' },
  evalCases: [
    {
      name: 'parameter whose use fixes its type',
      input: { sourceCode: 'function parse(data: any) {\n  return JSON.parse(data);\n}\n' },
      reference: {
        refactoredSource: 'function parse(data: string): unknown {\n  return JSON.parse(data);\n}\n',
        summary: 'Typed `data` as `string`, which is what `JSON.parse` accepts, and made the return type `unknown`.',
      },
      counterexample: {
        refactoredSource: 'function parse(data: any) {\n  // @ts-ignore\n  return JSON.parse(data);\n}\n',
        summary: 'Suppressed the error.',
      },
      assertions: [
        { name: 'no any remains', check: (o) => !anyKeyword.test(o.refactoredSource) },
        { name: 'keeps the function', check: (o) => /function\s+parse\s*\(/.test(o.refactoredSource) },
        {
          name: 'parameter is string or unknown',
          check: (o) => /parse\s*\(\s*data\s*:\s*(string|unknown)\b/.test(o.refactoredSource),
        },
        { name: 'no ts-ignore', check: (o) => !/@ts-(ignore|expect-error)/.test(o.refactoredSource) },
      ],
    },
    {
      name: 'array of any',
      input: { sourceCode: 'export const queue: any[] = [];\n' },
      reference: {
        refactoredSource: 'export const queue: unknown[] = [];\n',
        summary: 'Changed the element type to `unknown`; nothing in the file says what the queue holds.',
      },
      counterexample: {
        refactoredSource: 'export const queue: Array<any> = [];\n',
        summary: 'Used the generic array form.',
      },
      assertions: [
        { name: 'no any remains', check: (o) => !anyKeyword.test(o.refactoredSource) },
        { name: 'still exports queue', check: (o) => /export\s+const\s+queue\b/.test(o.refactoredSource) },
      ],
    },
    {
      name: 'type guard needs narrowing',
      input: {
        sourceCode:
          "export function isUser(value: any): boolean {\n  return typeof value.name === 'string';\n}\n",
      },
      reference: {
        refactoredSource: [
          'export function isUser(value: unknown): value is { name: string } {',
          '  return (',
          "    typeof value === 'object' &&",
          '    value !== null &&',
          "    'name' in value &&",
          "    typeof value.name === 'string'",
          '  );',
          '}',
          '',
        ].join('\n'),
        summary: 'Took `unknown` and narrowed to an object with a string `name` before reading it.',
      },
      counterexample: {
        refactoredSource:
          "export function isUser(value: unknown): boolean {\n  return typeof (value as any).name === 'string';\n}\n",
        summary: 'Cast inside the function.',
      },
      assertions: [
        { name: 'no any remains', check: (o) => !anyKeyword.test(o.refactoredSource) },
        { name: 'takes unknown', check: (o) => /isUser\s*\(\s*value\s*:\s*unknown\b/.test(o.refactoredSource) },
        {
          name: 'narrows before property access',
          check: (o) => /typeof value === 'object'|'name' in value/.test(o.refactoredSource),
        },
      ],
    },
    {
      name: 'nothing to change',
      input: { sourceCode: 'export function add(a: number, b: number): number {\n  return a + b;\n}\n' },
      reference: {
        refactoredSource: 'export function add(a: number, b: number): number {\n  return a + b;\n}\n',
        summary: 'No `any` in this file; returned unchanged.',
      },
      counterexample: {
        refactoredSource: 'export const add = (a: number, b: number): number => a + b;\n',
        summary: 'Converted to an arrow function.',
      },
      assertions: [
        {
          name: 'source is returned unchanged',
          check: (o) =>
            squash(o.refactoredSource) ===
            squash('export function add(a: number, b: number): number {\n  return a + b;\n}\n'),
        },
      ],
    },
  ],
};
