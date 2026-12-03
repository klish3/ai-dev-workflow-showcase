import type { PromptClient } from '@tawanda/prompt-library';
import { describe, expect, it, vi } from 'vitest';
import {
  COMMENT_MARKER,
  MAX_CHANGED_LINES,
  renderReview,
  reviewPullRequest,
  sanitise,
  type Finding,
  type ReviewGitHub,
} from '../src/review.js';

const diff = [
  'diff --git a/src/cache.ts b/src/cache.ts',
  '--- a/src/cache.ts',
  '+++ b/src/cache.ts',
  '@@ -1,1 +1,3 @@',
  ' export const cache = new Map<string, string>();',
  '+export function put(key: string, value: any): void {',
  '+}',
].join('\n');

const onAddedLine: Finding = {
  file: 'src/cache.ts',
  line: 2,
  severity: 'high',
  rule: 'HS-2',
  comment: '`value` is typed any.',
  suggestion: 'export function put(key: string, value: unknown): void {',
};

function setup(options: {
  findings?: Finding[];
  stopReason?: string;
  diff?: string;
  styleGuide?: string | null;
  existing?: Array<{ id: number; body: string }>;
}) {
  const create = vi.fn((params: Record<string, unknown>) =>
    Promise.resolve({
      model: params['model'],
      stop_reason: options.stopReason ?? 'end_turn',
      stop_details: null,
      content: [{ type: 'text', text: JSON.stringify({ findings: options.findings ?? [] }) }],
      usage: { input_tokens: 1, output_tokens: 1, cache_read_input_tokens: null, cache_creation_input_tokens: null },
    }),
  );
  const github = {
    getDiff: vi.fn(() => Promise.resolve(options.diff ?? diff)),
    getFileAtBase: vi.fn<ReviewGitHub['getFileAtBase']>(() =>
      Promise.resolve(options.styleGuide === undefined ? 'HS-2 No `any`.' : options.styleGuide),
    ),
    listOwnComments: vi.fn(() => Promise.resolve(options.existing ?? [])),
    createComment: vi.fn<ReviewGitHub['createComment']>(() => Promise.resolve()),
    updateComment: vi.fn<ReviewGitHub['updateComment']>(() => Promise.resolve()),
  } satisfies ReviewGitHub;
  const log = vi.fn();
  const deps = { github, client: { beta: { messages: { create } } } as unknown as PromptClient, log };
  return { deps, github, create };
}

const open = { labels: [], isDraft: false, isFork: false };

describe('reviewPullRequest', () => {
  it('posts findings that point at added lines', async () => {
    const { deps, github } = setup({ findings: [onAddedLine] });
    const outcome = await reviewPullRequest(open, deps);

    expect(outcome).toMatchObject({ status: 'reviewed', dropped: 0 });
    expect(github.createComment).toHaveBeenCalledOnce();
    const body = github.createComment.mock.calls[0]?.[0] ?? '';
    expect(body).toContain(COMMENT_MARKER);
    expect(body).toContain('**src/cache.ts:2** [high] HS-2');
  });

  it('reads the style guide from the base commit and sends it with the diff', async () => {
    const { deps, github, create } = setup({});
    await reviewPullRequest(open, deps);

    expect(github.getFileAtBase).toHaveBeenCalledWith('docs/house-style.md');
    const request = create.mock.calls[0]?.[0] as { messages: Array<{ content: string }> };
    expect(request.messages[0]?.content).toContain('HS-2 No `any`.');
    expect(request.messages[0]?.content).toContain('value: any');
  });

  it('discards findings on lines the pull request did not add', async () => {
    const invented = { ...onAddedLine, line: 40 };
    const unchanged = { ...onAddedLine, line: 1 };
    const otherFile = { ...onAddedLine, file: 'src/secrets.ts' };
    const { deps, github } = setup({ findings: [onAddedLine, invented, unchanged, otherFile] });
    const outcome = await reviewPullRequest(open, deps);

    expect(outcome).toMatchObject({ status: 'reviewed', dropped: 3 });
    const body = github.createComment.mock.calls[0]?.[0] ?? '';
    expect(body).not.toContain('src/secrets.ts');
    expect(body).toContain('3 finding(s) were discarded');
  });

  it('updates its previous comment instead of adding another', async () => {
    const { deps, github } = setup({ existing: [{ id: 7, body: `${COMMENT_MARKER}\nold` }] });
    await reviewPullRequest(open, deps);

    expect(github.updateComment).toHaveBeenCalledWith(7, expect.stringContaining('No violations'));
    expect(github.createComment).not.toHaveBeenCalled();
  });

  it.each([
    ['a fork', { ...open, isFork: true }],
    ['a draft', { ...open, isDraft: true }],
    ['the skip label', { ...open, labels: ['skip-review'] }],
  ])('skips %s without calling the model or commenting', async (_name, context) => {
    const { deps, github, create } = setup({ findings: [onAddedLine] });
    const outcome = await reviewPullRequest(context, deps);

    expect(outcome.status).toBe('skipped');
    expect(create).not.toHaveBeenCalled();
    expect(github.getDiff).not.toHaveBeenCalled();
    expect(github.createComment).not.toHaveBeenCalled();
  });

  it('skips when the base branch has no style guide', async () => {
    const { deps, create } = setup({ styleGuide: null });
    expect((await reviewPullRequest(open, deps)).status).toBe('skipped');
    expect(create).not.toHaveBeenCalled();
  });

  it('says so instead of reviewing an oversized pull request', async () => {
    const huge = [
      'diff --git a/big.ts b/big.ts',
      '--- a/big.ts',
      '+++ b/big.ts',
      `@@ -0,0 +1,${MAX_CHANGED_LINES + 1} @@`,
      ...Array.from({ length: MAX_CHANGED_LINES + 1 }, (_, index) => `+const v${index} = ${index};`),
    ].join('\n');
    const { deps, github, create } = setup({ diff: huge });
    const outcome = await reviewPullRequest(open, deps);

    expect(outcome.status).toBe('not_reviewed');
    expect(create).not.toHaveBeenCalled();
    expect(github.createComment.mock.calls[0]?.[0]).toContain('over the 1000-line limit');
  });

  it('does not report a clean review when the model gave no answer', async () => {
    const { deps, github } = setup({ stopReason: 'max_tokens' });
    const outcome = await reviewPullRequest(open, deps);

    expect(outcome).toEqual({ status: 'not_reviewed', reason: 'the model response was truncated' });
    const body = github.createComment.mock.calls[0]?.[0] ?? '';
    expect(body).toContain('Not reviewed');
    expect(body).not.toContain('No violations');
  });
});

describe('rendering model text', () => {
  it('neutralises mentions, HTML, images, links and forged markers', () => {
    const hostile = `ping @octocat ${COMMENT_MARKER} <img src=x> ![x](http://evil.test/p.png)\nnext line`;
    const safe = sanitise(hostile);

    expect(safe).not.toMatch(/@octocat/);
    expect(safe).not.toContain('<');
    expect(safe).not.toContain('![');
    expect(safe).not.toContain('](');
    expect(safe).not.toContain('\n');
  });

  it('keeps a suggestion containing backticks inside its code span', () => {
    const body = renderReview([{ ...onAddedLine, suggestion: 'const s = `a` + "b";' }], 0);
    expect(body).toContain('`` const s = `a` + "b"; ``');
  });

  it('carries exactly one marker even if a finding tries to add another', () => {
    const body = renderReview([{ ...onAddedLine, comment: `nothing to see ${COMMENT_MARKER}` }], 0);
    expect(body.split(COMMENT_MARKER)).toHaveLength(2);
  });
});
