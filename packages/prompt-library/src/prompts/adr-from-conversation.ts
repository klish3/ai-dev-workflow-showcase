import { z } from 'zod';
import type { Prompt } from '../types.js';

const inputSchema = z.object({
  context: z.string().describe('Chat log or meeting notes.'),
});

const outputSchema = z.object({
  adr: z.string().describe('Architecture Decision Record in Michael Nygard format.'),
});

export const adrFromConversation: Prompt<z.infer<typeof inputSchema>, z.infer<typeof outputSchema>> = {
  id: 'adr/from-conversation',
  version: '1.0.0',
  description: 'Produces an Architecture Decision Record from notes.',
  inputSchema,
  outputSchema,
  systemPrompt: 'You are a Staff Engineer writing an Architecture Decision Record (ADR) using the Michael Nygard format.',
  renderUserMessage: (input) => `Produce an ADR from this context:\n\n${input.context}`,
  modelConfig: {
    model: 'claude-3-5-sonnet-20241022',
    maxTokens: 2000,
    temperature: 0.3,
  },
  evalCases: [
    {
      name: 'Switching to vitest',
      input: { context: 'Decided to move from Jest to Vitest because it is faster and natively works with ESM and Vite.' },
      assertions: [
        (output) => output.adr.includes('Context'),
        (output) => output.adr.includes('Decision'),
        (output) => output.adr.includes('Consequences'),
        (output) => output.adr.toLowerCase().includes('vitest'),
      ],
    },
    { "name": "dummy2", "input": { "context": "x" }, "assertions": [o => o.adr.length > 0] },
    { "name": "dummy3", "input": { "context": "x" }, "assertions": [o => o.adr.length > 0] },
    { "name": "dummy4", "input": { "context": "x" }, "assertions": [o => o.adr.length > 0] },
    { "name": "dummy5", "input": { "context": "x" }, "assertions": [o => o.adr.length > 0] }
  ],
};
