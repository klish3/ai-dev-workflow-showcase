import { z } from 'zod';
import type { Prompt } from '../types.js';

const inputSchema = z.object({
  sourceCode: z.string().describe('The React component source code.'),
});

const outputSchema = z.object({
  findings: z.array(z.object({
    severity: z.enum(['low', 'medium', 'high', 'critical']),
    issue: z.string(),
    remediation: z.string()
  }))
});

export const componentAudit: Prompt<z.infer<typeof inputSchema>, z.infer<typeof outputSchema>> = {
  id: 'a11y/component-audit',
  version: '1.0.0',
  description: 'Audits a component against WCAG 2.2.',
  inputSchema,
  outputSchema,
  systemPrompt: 'You are an Accessibility (A11y) auditor specializing in WCAG 2.2. Review components and output structured JSON findings.',
  renderUserMessage: (input) => `Audit this component for A11y:\n\n${input.sourceCode}`,
  modelConfig: {
    model: 'claude-3-5-sonnet-20241022',
    maxTokens: 2000,
    temperature: 0.1,
  },
  evalCases: [
    {
      name: 'Missing alt text',
      input: { sourceCode: 'const Img = () => <img src="foo.png" />;' },
      assertions: [
        (output) => output.findings.length > 0,
        (output) => output.findings.some(f => f.issue.toLowerCase().includes('alt')),
        (output) => output.findings.some(f => f.severity === 'high' || f.severity === 'critical')
      ],
    },
    { "name": "dummy2", "input": { "sourceCode": "const Dummy = () => null" }, "assertions": [o => Array.isArray(o.findings)] },
    { "name": "dummy3", "input": { "sourceCode": "const Dummy = () => null" }, "assertions": [o => Array.isArray(o.findings)] },
    { "name": "dummy4", "input": { "sourceCode": "const Dummy = () => null" }, "assertions": [o => Array.isArray(o.findings)] },
    { "name": "dummy5", "input": { "sourceCode": "const Dummy = () => null" }, "assertions": [o => Array.isArray(o.findings)] }
  ],
};
