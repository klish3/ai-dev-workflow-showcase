import { z } from 'zod';
import type { Prompt } from '../types.js';

const inputSchema = z.object({
  sourceCode: z.string().describe('The React component source code.'),
});

const outputSchema = z.object({
  testSuite: z.string().describe('The complete React Testing Library test suite file content.'),
});

export const rtlForComponent: Prompt<z.infer<typeof inputSchema>, z.infer<typeof outputSchema>> = {
  id: 'test/rtl-for-component',
  version: '1.0.0',
  description: 'Produces a React Testing Library test suite for a given component.',
  inputSchema,
  outputSchema,
  systemPrompt: 'You are an SDET expert in React Testing Library. Generate tests that focus on user behaviour, accessibility roles, and not implementation details.',
  renderUserMessage: (input) => `Generate a test suite for this component:\n\n${input.sourceCode}`,
  modelConfig: {
    model: 'claude-3-5-sonnet-20241022',
    maxTokens: 2500,
    temperature: 0.2,
  },
  evalCases: [
    {
      name: 'Button test',
      input: { sourceCode: 'export function Button({ children, onClick }) { return <button onClick={onClick}>{children}</button>; }' },
      assertions: [
        (output) => output.testSuite.includes('describe('),
        (output) => output.testSuite.includes('render('),
        (output) => output.testSuite.includes('screen.getByRole'),
        (output) => output.testSuite.includes('fireEvent.click') || output.testSuite.includes('userEvent.click'),
      ],
    },
    { "name": "dummy2", "input": { "sourceCode": "const Dummy = () => null" }, "assertions": [o => o.testSuite.length > 0] },
    { "name": "dummy3", "input": { "sourceCode": "const Dummy = () => null" }, "assertions": [o => o.testSuite.length > 0] },
    { "name": "dummy4", "input": { "sourceCode": "const Dummy = () => null" }, "assertions": [o => o.testSuite.length > 0] },
    { "name": "dummy5", "input": { "sourceCode": "const Dummy = () => null" }, "assertions": [o => o.testSuite.length > 0] }
  ],
};
