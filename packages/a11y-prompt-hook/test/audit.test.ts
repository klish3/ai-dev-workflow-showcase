import type { PromptClient } from '@tawanda/prompt-library';
import { describe, expect, it, vi } from 'vitest';
import { auditFiles, renderOutcome, type Finding } from '../src/index.js';

function clientReplying(reply: (call: number) => { findings: Finding[]; stopReason?: string } | Error) {
  const create = vi.fn((params: Record<string, unknown>) => {
    const next = reply(create.mock.calls.length - 1);
    if (next instanceof Error) return Promise.reject(next);
    return Promise.resolve({
      model: params['model'],
      stop_reason: next.stopReason ?? 'end_turn',
      stop_details: null,
      content: [{ type: 'text', text: JSON.stringify({ findings: next.findings }) }],
      usage: { input_tokens: 1, output_tokens: 1, cache_read_input_tokens: null, cache_creation_input_tokens: null },
    });
  });
  return { client: { beta: { messages: { create } } } as unknown as PromptClient, create };
}

const finding = (severity: Finding['severity']): Finding => ({
  severity,
  issue: `${severity} issue`,
  remediation: 'fix it',
});
const readFile = (path: string): string => `// ${path}\nexport const C = () => <img src="x.png" />;`;

describe('auditFiles', () => {
  it('sends each file through the audit prompt', async () => {
    const { client, create } = clientReplying(() => ({ findings: [] }));
    await auditFiles(['a.tsx', 'b.tsx'], { client, readFile });

    expect(create).toHaveBeenCalledTimes(2);
    const first = create.mock.calls[0]?.[0] as { messages: Array<{ content: string }> };
    expect(first.messages[0]?.content).toContain('// a.tsx');
  });

  it.each(['high', 'critical'] as const)('blocks on a %s finding', async (severity) => {
    const { client } = clientReplying(() => ({ findings: [finding('low'), finding(severity)] }));
    expect((await auditFiles(['a.tsx'], { client, readFile })).blocked).toBe(true);
  });

  it('does not block on low and medium findings', async () => {
    const { client } = clientReplying(() => ({ findings: [finding('low'), finding('medium')] }));
    const outcome = await auditFiles(['a.tsx'], { client, readFile });
    expect(outcome.blocked).toBe(false);
    expect(outcome.files[0]).toMatchObject({ status: 'audited' });
  });

  it('fails open when the request fails', async () => {
    const { client } = clientReplying(() => new Error('connection refused'));
    const outcome = await auditFiles(['a.tsx'], { client, readFile });
    expect(outcome).toEqual({
      blocked: false,
      files: [{ file: 'a.tsx', status: 'skipped', reason: 'connection refused' }],
    });
  });

  it('fails open on a truncated response rather than treating it as clean', async () => {
    const { client } = clientReplying(() => ({ findings: [], stopReason: 'max_tokens' }));
    const outcome = await auditFiles(['a.tsx'], { client, readFile });
    expect(outcome.files[0]).toEqual({ file: 'a.tsx', status: 'skipped', reason: 'model response was truncated' });
  });

  it('still blocks on one file when another could not be audited', async () => {
    const { client } = clientReplying((call) => (call === 0 ? new Error('timeout') : { findings: [finding('critical')] }));
    expect((await auditFiles(['a.tsx', 'b.tsx'], { client, readFile })).blocked).toBe(true);
  });
});

describe('renderOutcome', () => {
  it('shows findings, skips and the block notice', () => {
    const text = renderOutcome({
      blocked: true,
      files: [
        { file: 'ok.tsx', status: 'audited', findings: [] },
        { file: 'bad.tsx', status: 'audited', findings: [finding('high')] },
        { file: 'unknown.tsx', status: 'skipped', reason: 'timeout' },
      ],
    });
    expect(text).toContain('✓ ok.tsx');
    expect(text).toContain('[HIGH] high issue');
    expect(text).toContain('? unknown.tsx: not audited (timeout)');
    expect(text).toContain('Commit blocked');
  });
});
