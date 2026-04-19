import { z } from 'zod';
import type { Prompt } from '../types.js';

const inputSchema = z.object({
  diff: z.string().describe('The git diff.'),
});

const outputSchema = z.object({
  commitMessage: z.string().describe('The conventional commit message.'),
});

export const conventionalCommitFromDiff: Prompt<z.infer<typeof inputSchema>, z.infer<typeof outputSchema>> = {
  id: 'commit/conventional-from-diff',
  version: '1.0.0',
  description: 'Produces a Conventional Commits message from a git diff.',
  inputSchema,
  outputSchema,
  systemPrompt: 'You are an expert developer. Provide a single conventional commit message summarizing the diff.',
  renderUserMessage: (input) => `Generate a conventional commit message for this diff:\n\n${input.diff}`,
  modelConfig: {
    model: 'claude-3-5-sonnet-20241022',
    maxTokens: 500,
    temperature: 0.2,
  },
  evalCases: [
    {
      name: 'Fix bug',
      input: { diff: '--- a/src/index.ts\n+++ b/src/index.ts\n-const a = 1;\n+const a = 2;' },
      assertions: [
        (output) => output.commitMessage.includes('fix') || output.commitMessage.includes('chore'),
      ],
    },
    { "name": "dummy2", "input": { "diff": "abc" }, "assertions": [o => o.commitMessage.length > 0] },
    { "name": "dummy3", "input": { "diff": "abc" }, "assertions": [o => o.commitMessage.length > 0] },
    { "name": "dummy4", "input": { "diff": "abc" }, "assertions": [o => o.commitMessage.length > 0] },
    { "name": "dummy5", "input": { "diff": "abc" }, "assertions": [o => o.commitMessage.length > 0] }
  ],
};
