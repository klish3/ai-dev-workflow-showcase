import { fileURLToPath } from 'node:url';
import type { PromptClient } from '@tawanda/prompt-library';
import { describe, expect, it, vi } from 'vitest';
import { classifyUsages, renderMarkdown, scanForAny, type AnyUsage } from '../src/index.js';

const fixtures = fileURLToPath(new URL('./fixtures', import.meta.url));

describe('scanForAny', () => {
  it('finds every any type keyword in a directory, in order', () => {
    expect(scanForAny(['sample'], fixtures)).toEqual([
      { file: 'sample/loose.ts', line: 1, snippet: 'data: any' },
      { file: 'sample/loose.ts', line: 5, snippet: 'any[]' },
      { file: 'sample/loose.ts', line: 8, snippet: 'value as any' },
      { file: 'sample/view.tsx', line: 1, snippet: 'props: any' },
    ]);
  });

  it('ignores the word in comments and strings', () => {
    expect(scanForAny(['sample/typed.ts'], fixtures)).toEqual([]);
  });

  it('accepts a single file', () => {
    expect(scanForAny(['sample/view.tsx'], fixtures)).toHaveLength(1);
  });

  it('throws on a path that does not exist', () => {
    expect(() => scanForAny(['missing'], fixtures)).toThrow();
  });
});

const first: AnyUsage = { file: 'a.ts', line: 1, snippet: 'data: any' };
const second: AnyUsage = { file: 'a.ts', line: 9, snippet: '(...args: any[]) => void' };
const third: AnyUsage = { file: 'b.ts', line: 3, snippet: 'x: any' };
const usages: AnyUsage[] = [first, second, third];

function clientReplying(reply: (call: number) => { text: string; stopReason?: string } | Error) {
  const create = vi.fn((params: Record<string, unknown>) => {
    const next = reply(create.mock.calls.length - 1);
    if (next instanceof Error) return Promise.reject(next);
    return Promise.resolve({
      model: params['model'],
      stop_reason: next.stopReason ?? 'end_turn',
      stop_details: null,
      content: [{ type: 'text', text: next.text }],
      usage: { input_tokens: 1, output_tokens: 1, cache_read_input_tokens: null, cache_creation_input_tokens: null },
    });
  });
  return { client: { beta: { messages: { create } } } as unknown as PromptClient, create };
}

const answer = (entries: Array<[string, 'lazy' | 'legitimate_escape']>): string =>
  JSON.stringify({
    classifications: entries.map(([id, classification]) => ({
      id,
      classification,
      reason: `because ${id}`,
      suggestedReplacement: classification === 'lazy' ? 'string' : null,
    })),
  });

const options = { readFile: () => 'source', warn: () => {} };

describe('classifyUsages', () => {
  it('makes one request per file and maps answers back by id', async () => {
    const { client, create } = clientReplying((call) => ({
      text: call === 0 ? answer([['u2', 'legitimate_escape'], ['u1', 'lazy']]) : answer([['u1', 'lazy']]),
    }));
    const reports = await classifyUsages(usages, { client, ...options });

    expect(create).toHaveBeenCalledTimes(2);
    expect(reports.map((report) => [report.file, report.line, report.classification])).toEqual([
      ['a.ts', 1, 'lazy'],
      ['a.ts', 9, 'legitimate_escape'],
      ['b.ts', 3, 'lazy'],
    ]);
    expect(reports[0]).toMatchObject({ reason: 'because u1', suggestedReplacement: 'string' });
  });

  it('marks a failed request as unclassified, not lazy', async () => {
    const { client } = clientReplying((call) => (call === 0 ? new Error('529 overloaded') : { text: answer([['u1', 'lazy']]) }));
    const reports = await classifyUsages(usages, { client, ...options });

    expect(reports.map((report) => report.classification)).toEqual(['unclassified', 'unclassified', 'lazy']);
    expect(reports[0]?.reason).toContain('529 overloaded');
  });

  it('marks a usage the model skipped as unclassified', async () => {
    const { client } = clientReplying(() => ({ text: answer([['u1', 'lazy']]) }));
    const reports = await classifyUsages(usages.slice(0, 2), { client, ...options });
    expect(reports.map((report) => report.classification)).toEqual(['lazy', 'unclassified']);
  });

  it('marks a truncated response as unclassified', async () => {
    const { client } = clientReplying(() => ({ text: '{"classif', stopReason: 'max_tokens' }));
    const reports = await classifyUsages(usages.slice(2), { client, ...options });
    expect(reports[0]).toMatchObject({ classification: 'unclassified', reason: 'model response was truncated' });
  });
});

describe('renderMarkdown', () => {
  it('reports a clean scan', () => {
    expect(renderMarkdown([], null)).toContain('No `any` found.');
  });

  it('lists locations for an offline scan', () => {
    const markdown = renderMarkdown(usages, null);
    expect(markdown).toContain('Found 3 use(s)');
    expect(markdown).toContain('- `b.ts:3`');
  });

  it('summarises classifications', () => {
    const markdown = renderMarkdown(usages, [
      { ...first, classification: 'lazy', reason: 'r', suggestedReplacement: 'string' },
      { ...second, classification: 'legitimate_escape', reason: 'r', suggestedReplacement: null },
      { ...third, classification: 'unclassified', reason: 'r', suggestedReplacement: null },
    ]);
    expect(markdown).toContain('1 lazy, 1 legitimate, 1 unclassified');
    expect(markdown).toContain('- **Suggestion:** `string`');
  });
});
