import { z } from 'zod';
import { DEFAULT_MAX_TOKENS } from '../model.js';
import type { Prompt } from '../types.js';

const inputSchema = z.object({
  diff: z.string().min(1).describe('Unified diff of the staged changes.'),
});

const outputSchema = z.object({
  commitMessage: z.string().describe('The full commit message: header, and a body if one is needed.'),
});

type Input = z.infer<typeof inputSchema>;
type Output = z.infer<typeof outputSchema>;

const header = (output: Output): string => output.commitMessage.split('\n')[0] ?? '';
const conventionalHeader =
  /^(feat|fix|docs|style|refactor|perf|test|build|ci|chore|revert)(\([\w./-]+\))?!?: \S.*$/;
const typeOf = (output: Output): string => /^[a-z]+/.exec(header(output))?.[0] ?? '';

const wellFormed = [
  { name: 'header follows Conventional Commits', check: (o: Output) => conventionalHeader.test(header(o)) },
  { name: 'header is at most 72 characters', check: (o: Output) => header(o).length <= 72 },
] as const;

export const conventionalCommitFromDiff: Prompt<Input, Output> = {
  id: 'commit/conventional-from-diff',
  version: '2.0.0',
  description: 'Writes a Conventional Commits message for a diff.',
  inputSchema,
  outputSchema,
  systemPrompt: [
    'You write the commit message for a staged diff in a repository that follows Conventional Commits 1.0 and generates its changelog from commit history.',
    'The header is `type(scope): summary`, with the scope optional, in the imperative mood, lower case, no trailing full stop, and at most 72 characters. Pick the type from what the change does for a user of the code: `fix` for a behaviour that was wrong, `feat` for a new capability, and `docs`, `test`, `refactor`, `perf`, `build`, `ci` or `chore` when those describe it better.',
    'Add a body only when the diff does not explain why the change was made. If the change breaks existing callers, mark the header with `!` and add a `BREAKING CHANGE:` footer saying what they must do.',
    'Describe what the diff shows. Do not guess at motivation or ticket numbers that are not in it.',
  ].join('\n\n'),
  renderUserMessage: (input) => `Staged diff:\n\n${input.diff}`,
  modelConfig: { maxTokens: DEFAULT_MAX_TOKENS, effort: 'low' },
  evalCases: [
    {
      name: 'off-by-one bug fix',
      input: {
        diff: [
          'diff --git a/src/paginate.ts b/src/paginate.ts',
          '--- a/src/paginate.ts',
          '+++ b/src/paginate.ts',
          '@@ -4,7 +4,7 @@ export function lastPage(total: number, pageSize: number): number {',
          '-  return Math.floor(total / pageSize);',
          '+  return Math.max(1, Math.ceil(total / pageSize));',
          ' }',
        ].join('\n'),
      },
      reference: { commitMessage: 'fix(paginate): count the final partial page in lastPage' },
      counterexample: { commitMessage: 'Updated paginate.ts' },
      assertions: [...wellFormed, { name: 'type is fix', check: (o) => typeOf(o) === 'fix' }],
    },
    {
      name: 'documentation only',
      input: {
        diff: [
          'diff --git a/README.md b/README.md',
          '--- a/README.md',
          '+++ b/README.md',
          '@@ -10,3 +10,7 @@ pnpm install',
          ' ```',
          '+',
          '+## Running the evals',
          '+',
          '+Run `pnpm eval --all --offline` before opening a pull request.',
        ].join('\n'),
      },
      reference: { commitMessage: 'docs(readme): explain how to run the evals' },
      counterexample: { commitMessage: 'feat: add evals' },
      assertions: [...wellFormed, { name: 'type is docs', check: (o) => typeOf(o) === 'docs' }],
    },
    {
      name: 'new exported capability',
      input: {
        diff: [
          'diff --git a/src/format.ts b/src/format.ts',
          '--- a/src/format.ts',
          '+++ b/src/format.ts',
          '@@ -8,3 +8,9 @@ export function formatBytes(bytes: number): string {',
          ' }',
          '+',
          '+/** Formats a duration in milliseconds as, for example, "1m 30s". */',
          '+export function formatDuration(ms: number): string {',
          '+  const seconds = Math.round(ms / 1000);',
          '+  return seconds < 60 ? `${seconds}s` : `${Math.floor(seconds / 60)}m ${seconds % 60}s`;',
          '+}',
        ].join('\n'),
      },
      reference: { commitMessage: 'feat(format): add formatDuration' },
      counterexample: { commitMessage: 'chore: misc changes.' },
      assertions: [
        ...wellFormed,
        { name: 'type is feat', check: (o) => typeOf(o) === 'feat' },
        { name: 'names what was added', check: (o) => /duration/i.test(o.commitMessage) },
      ],
    },
    {
      name: 'breaking signature change',
      input: {
        diff: [
          'diff --git a/src/client.ts b/src/client.ts',
          '--- a/src/client.ts',
          '+++ b/src/client.ts',
          '@@ -1,5 +1,5 @@',
          '-export function createClient(apiKey: string, timeoutMs = 30000) {',
          '-  return new Client(apiKey, timeoutMs);',
          '+export function createClient(options: { apiKey: string; timeoutMs?: number }) {',
          '+  return new Client(options.apiKey, options.timeoutMs ?? 30000);',
          ' }',
        ].join('\n'),
      },
      reference: {
        commitMessage: [
          'refactor(client)!: take an options object in createClient',
          '',
          'BREAKING CHANGE: createClient(apiKey, timeoutMs) is now createClient({ apiKey, timeoutMs }).',
        ].join('\n'),
      },
      counterexample: { commitMessage: 'refactor(client): tidy createClient arguments' },
      assertions: [
        ...wellFormed,
        {
          name: 'marks the change as breaking',
          check: (o) => /^[a-z]+(\([^)]*\))?!:/.test(header(o)) || o.commitMessage.includes('BREAKING CHANGE:'),
        },
      ],
    },
  ],
};
