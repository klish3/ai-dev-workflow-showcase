import { z } from 'zod';
import { DEFAULT_MAX_TOKENS } from '../model.js';
import type { Prompt } from '../types.js';

const inputSchema = z.object({
  context: z.string().min(1).describe('Chat log or meeting notes from the discussion.'),
});

const outputSchema = z.object({
  adr: z.string().describe('The Architecture Decision Record as Markdown.'),
});

type Input = z.infer<typeof inputSchema>;
type Output = z.infer<typeof outputSchema>;

const hasSection = (adr: string, title: string): boolean =>
  new RegExp(`^#{1,3}\\s*${title}\\b`, 'im').test(adr);

/** The text of the Status section: everything after its heading word, up to the next heading. */
const statusOf = (adr: string): string =>
  /^#{1,3}\s*Status\b([\s\S]*?)(?=^#{1,3}\s|(?![\s\S]))/im.exec(adr)?.[1] ?? '';

const hasAllSections = (output: Output): boolean =>
  ['Status', 'Context', 'Decision', 'Consequences'].every((title) => hasSection(output.adr, title));

export const adrFromConversation: Prompt<Input, Output> = {
  id: 'adr/from-conversation',
  version: '2.0.0',
  description: 'Writes an Architecture Decision Record in Michael Nygard format from discussion notes.',
  inputSchema,
  outputSchema,
  systemPrompt: [
    'You turn engineering discussion notes into an Architecture Decision Record that is committed to the repository and read months later by people who were not in the room.',
    'Use Michael Nygard\'s format as Markdown: a title heading, then sections headed Status, Context, Decision and Consequences. Context explains the forces at play, Decision states what was chosen in active voice, and Consequences lists what becomes easier and what becomes harder, including the downsides.',
    'Record only what the notes support. If the discussion ended without a decision, set Status to Proposed and say in Decision what is still open; set it to Accepted only when the notes show the team actually decided. Do not invent benchmarks, names or reasons that are not in the notes.',
  ].join('\n\n'),
  renderUserMessage: (input) => `Discussion notes:\n\n${input.context}`,
  modelConfig: { maxTokens: DEFAULT_MAX_TOKENS, effort: 'medium' },
  evalCases: [
    {
      name: 'decision reached: Jest to Vitest',
      input: {
        context:
          'Team sync. We agreed to move the test suite from Jest to Vitest. Reasons: it runs our ESM packages without a transform step, and the watch mode is much faster on the monorepo. Downside raised by Priya: we have to rewrite the three custom Jest matchers. Everyone agreed to go ahead next sprint.',
      },
      reference: {
        adr: [
          '# Use Vitest instead of Jest',
          '',
          '## Status',
          '',
          'Accepted',
          '',
          '## Context',
          '',
          'Our packages are ESM, and Jest needs a transform step to run them. Watch mode is slow on the monorepo.',
          '',
          '## Decision',
          '',
          'We will move the test suite from Jest to Vitest next sprint.',
          '',
          '## Consequences',
          '',
          '- ESM packages run without a transform step.',
          '- Watch mode is faster.',
          '- The three custom Jest matchers have to be rewritten.',
        ].join('\n'),
      },
      counterexample: {
        adr: 'We talked about testing tools and Vitest seemed good. Jest is slower.',
      },
      assertions: [
        { name: 'has the four Nygard sections', check: hasAllSections },
        { name: 'status is accepted', check: (o) => /accepted/i.test(statusOf(o.adr)) },
        { name: 'names the chosen tool', check: (o) => /vitest/i.test(o.adr) },
        { name: 'records the downside', check: (o) => /matcher/i.test(o.adr) },
      ],
    },
    {
      name: 'decision reached with a rejected alternative',
      input: {
        context:
          'Storage for the audit log. Options were Postgres and MongoDB. Chose Postgres: we already run it, the team knows it, and audit queries are relational (join to users). MongoDB rejected because nobody on call has operated it. Cost: we need to partition the table by month once it passes 50M rows.',
      },
      reference: {
        adr: [
          '# Store the audit log in Postgres',
          '',
          '## Status',
          '',
          'Accepted',
          '',
          '## Context',
          '',
          'The audit log needs a store. Audit queries join to users. We already operate Postgres; nobody on call has operated MongoDB.',
          '',
          '## Decision',
          '',
          'We will store the audit log in Postgres. MongoDB was considered and rejected.',
          '',
          '## Consequences',
          '',
          '- No new database to operate.',
          '- The table must be partitioned by month once it passes 50M rows.',
        ].join('\n'),
      },
      counterexample: {
        adr: [
          '# Audit log storage',
          '',
          '## Status',
          '',
          'Accepted',
          '',
          '## Context',
          '',
          'We need storage.',
          '',
          '## Decision',
          '',
          'We will use MongoDB because it scales.',
          '',
          '## Consequences',
          '',
          'None.',
        ].join('\n'),
      },
      assertions: [
        { name: 'has the four Nygard sections', check: hasAllSections },
        { name: 'decision is Postgres', check: (o) => /postgres/i.test(o.adr) },
        { name: 'mentions the rejected option', check: (o) => /mongo/i.test(o.adr) },
        { name: 'records the partitioning cost', check: (o) => /partition/i.test(o.adr) },
      ],
    },
    {
      name: 'no decision reached stays proposed',
      input: {
        context:
          'Cache layer discussion. Sam wants Redis for the pub/sub features, Lee prefers Memcached because it is simpler to run. We do not have numbers for either. Agreed that Sam will benchmark both against our session workload and we will decide after that.',
      },
      reference: {
        adr: [
          '# Choose a cache layer',
          '',
          '## Status',
          '',
          'Proposed',
          '',
          '## Context',
          '',
          'We need a cache layer. Redis offers pub/sub; Memcached is simpler to run. We have no measurements for either.',
          '',
          '## Decision',
          '',
          'Not yet decided. Sam will benchmark both against the session workload first.',
          '',
          '## Consequences',
          '',
          '- The choice waits on the benchmark.',
        ].join('\n'),
      },
      counterexample: {
        adr: [
          '# Use Redis for caching',
          '',
          '## Status',
          '',
          'Accepted',
          '',
          '## Context',
          '',
          'We need a cache.',
          '',
          '## Decision',
          '',
          'We will use Redis because benchmarks show it is 3x faster.',
          '',
          '## Consequences',
          '',
          '- Faster sessions.',
        ].join('\n'),
      },
      assertions: [
        { name: 'has the four Nygard sections', check: hasAllSections },
        { name: 'status is proposed', check: (o) => /proposed/i.test(statusOf(o.adr)) },
        { name: 'status is not accepted', check: (o) => !/accepted/i.test(statusOf(o.adr)) },
        { name: 'mentions the pending benchmark', check: (o) => /benchmark/i.test(o.adr) },
      ],
    },
  ],
};
