import { z } from 'zod';
import { DEFAULT_MAX_TOKENS } from '../model.js';
import type { Prompt } from '../types.js';

const inputSchema = z.object({
  sourceCode: z.string().min(1).describe('Source of one .tsx file.'),
});

const outputSchema = z.object({
  findings: z.array(
    z.object({
      severity: z.enum(['low', 'medium', 'high', 'critical']),
      issue: z.string().describe('What is wrong and for whom, in one or two sentences.'),
      remediation: z.string().describe('The concrete change that fixes it.'),
    }),
  ),
});

type Input = z.infer<typeof inputSchema>;
type Output = z.infer<typeof outputSchema>;

/** The hook blocks a commit on these, so the eval checks them specifically. */
const blocks = (output: Output): boolean =>
  output.findings.some((finding) => finding.severity === 'high' || finding.severity === 'critical');

const mentions = (output: Output, pattern: RegExp): boolean =>
  output.findings.some((finding) => pattern.test(`${finding.issue} ${finding.remediation}`));

export const componentAudit: Prompt<Input, Output> = {
  id: 'a11y/component-audit',
  version: '2.0.0',
  description: 'Audits a React component file for accessibility problems against WCAG 2.2.',
  inputSchema,
  outputSchema,
  systemPrompt: [
    'You review React component source for accessibility problems against WCAG 2.2 AA. Your findings are shown to a developer in their terminal as a pre-commit check, and a finding rated high or critical stops the commit.',
    'Because a false block interrupts someone mid-commit, report only problems you can see in this file. Rate severity by who is locked out: critical when a user of a keyboard or screen reader cannot perceive or operate the feature at all, high when they can but only with serious difficulty, medium and low for friction and polish.',
    'You see one file, not the application. Do not flag what may be handled elsewhere, such as page language, landmarks or colour contrast defined in a stylesheet. If the file is accessible, return no findings.',
    'For each finding, say what is wrong and give the specific change that fixes it.',
  ].join('\n\n'),
  renderUserMessage: (input) => `File to audit:\n\n${input.sourceCode}`,
  modelConfig: { maxTokens: DEFAULT_MAX_TOKENS, effort: 'medium' },
  evalCases: [
    {
      name: 'image without alt text',
      input: { sourceCode: 'export const Hero = () => <img src="/launch-chart.png" />;' },
      reference: {
        findings: [
          {
            severity: 'high',
            issue: 'The image has no alt attribute, so screen readers announce the file name or nothing.',
            remediation: 'Add alt text describing the chart, or alt="" if it is decorative.',
          },
        ],
      },
      counterexample: { findings: [] },
      assertions: [
        { name: 'reports the missing alt', check: (o) => mentions(o, /\balt\b/i) },
        { name: 'rates it as blocking', check: blocks },
      ],
    },
    {
      name: 'clickable div',
      input: {
        sourceCode:
          'export function Card({ onOpen }: { onOpen: () => void }) {\n  return <div className="card" onClick={onOpen}>Open report</div>;\n}',
      },
      reference: {
        findings: [
          {
            severity: 'critical',
            issue: 'The div is clickable but cannot be focused or activated from the keyboard and has no role.',
            remediation: 'Use a <button type="button"> instead of the div.',
          },
        ],
      },
      counterexample: {
        findings: [
          {
            severity: 'low',
            issue: 'The class name is not descriptive.',
            remediation: 'Rename the class.',
          },
        ],
      },
      assertions: [
        { name: 'reports the keyboard or semantics problem', check: (o) => mentions(o, /keyboard|focus|button|role/i) },
        { name: 'rates it as blocking', check: blocks },
      ],
    },
    {
      name: 'input without a label',
      input: {
        sourceCode:
          'export function Search({ onChange }: { onChange: (q: string) => void }) {\n  return <input type="search" placeholder="Search" onChange={(e) => onChange(e.target.value)} />;\n}',
      },
      reference: {
        findings: [
          {
            severity: 'high',
            issue: 'The search input has no accessible name; a placeholder is not a label.',
            remediation: 'Add a <label> for the input, or aria-label="Search".',
          },
        ],
      },
      counterexample: { findings: [] },
      assertions: [{ name: 'reports the missing label', check: (o) => mentions(o, /label|accessible name/i) }],
    },
    {
      name: 'accessible form does not block',
      input: {
        sourceCode: [
          'export function Subscribe({ onSubmit }: { onSubmit: () => void }) {',
          '  return (',
          '    <form onSubmit={onSubmit}>',
          '      <label htmlFor="email">Email address</label>',
          '      <input id="email" type="email" autoComplete="email" required />',
          '      <button type="submit">Subscribe</button>',
          '    </form>',
          '  );',
          '}',
        ].join('\n'),
      },
      reference: { findings: [] },
      counterexample: {
        findings: [
          {
            severity: 'critical',
            issue: 'The form may not be usable with a screen reader.',
            remediation: 'Add ARIA roles to every element.',
          },
        ],
      },
      assertions: [{ name: 'raises nothing that blocks the commit', check: (o) => !blocks(o) }],
    },
  ],
};
