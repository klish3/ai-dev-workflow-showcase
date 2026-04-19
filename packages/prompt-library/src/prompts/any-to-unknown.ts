import { z } from 'zod';
import type { Prompt } from '../types.js';

const inputSchema = z.object({
  sourceCode: z.string().describe('The TypeScript source code containing any types.'),
});

const outputSchema = z.object({
  diff: z.string().describe('Unified diff of the changes removing any.'),
});

export const anyToUnknown: Prompt<z.infer<typeof inputSchema>, z.infer<typeof outputSchema>> = {
  id: 'refactor/any-to-unknown',
  version: '1.0.0',
  description: 'Replaces every any with a correctly narrowed type or unknown.',
  inputSchema,
  outputSchema,
  systemPrompt: 'You are an expert TypeScript developer. Your job is to replace any tokens with unknown or a narrowed correct type. Provide only the unified diff.',
  renderUserMessage: (input) => `Please refactor this file to remove any:\n\n${input.sourceCode}`,
  modelConfig: {
    model: 'claude-3-5-sonnet-20241022',
    maxTokens: 2000,
    temperature: 0.1,
  },
  evalCases: [
    {
      name: 'Simple any to unknown',
      input: { sourceCode: 'function parse(data: any) { return JSON.parse(data); }' },
      assertions: [
        (output) => output.diff.includes('-function parse(data: any)'),
        (output) => output.diff.includes('+function parse(data: unknown)'),
        (output) => !output.diff.includes(' any)'),
      ],
    },
    {
      name: 'Array of any',
      input: { sourceCode: 'const list: any[] = [];' },
      assertions: [(output) => output.diff.includes('unknown[]') || output.diff.includes('Array<unknown>')],
    },
    {
      name: 'Return type any',
      input: { sourceCode: 'function fetch(): any { return {}; }' },
      assertions: [(output) => output.diff.includes('unknown') || output.diff.includes('Record')],
    },
    {
      name: 'Generic any',
      input: { sourceCode: 'type Box = Promise<any>;' },
      assertions: [(output) => output.diff.includes('Promise<unknown>')],
    },
    {
      name: 'Multiple any',
      input: { sourceCode: 'function map(a: any, b: any): any[] { return []; }' },
      assertions: [(output) => output.diff.includes('unknown')],
    },
  ],
};
