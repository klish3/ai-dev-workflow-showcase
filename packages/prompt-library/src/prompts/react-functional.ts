import { z } from 'zod';
import type { Prompt } from '../types.js';

const inputSchema = z.object({
  spec: z.string().describe('The specification for the React component.'),
});

const outputSchema = z.object({
  componentName: z.string(),
  propsInterface: z.string(),
  body: z.string(),
  testStub: z.string(),
});

export const reactFunctional: Prompt<z.infer<typeof inputSchema>, z.infer<typeof outputSchema>> = {
  id: 'component/react-functional',
  version: '1.0.0',
  description: 'Generates a React 19 functional component from a spec.',
  inputSchema,
  outputSchema,
  systemPrompt: 'You are an expert React frontend developer building functional components. Output only raw code block without markdown wrapping if instructed by schema structure, or respond directly with perfectly formatted JSON where specified.',
  renderUserMessage: (input) => `Please generate a component from the following spec: ${input.spec}`,
  modelConfig: {
    model: 'claude-3-5-sonnet-20241022',
    maxTokens: 2000,
    temperature: 0.2,
  },
  evalCases: [
    {
      name: 'Simple button',
      input: { spec: 'A simple primary button that accepts an onClick handler and children.' },
      assertions: [
        (output) => output.componentName === 'Button',
        (output) => output.propsInterface.includes('onClick'),
        (output) => output.body.includes('export function Button'),
        (output) => output.testStub.includes('describe('),
        (output) => !output.body.includes('any'),
      ],
    },
    {
      name: 'User card',
      input: { spec: 'A user card displaying avatar URL, name, and email.' },
      assertions: [
        (output) => output.componentName === 'UserCard',
        (output) => output.propsInterface.includes('avatarUrl'),
        (output) => output.propsInterface.includes('name'),
        (output) => output.propsInterface.includes('email'),
        (output) => output.body.includes('<img'),
      ],
    },
    {
      name: 'Counter component',
      input: { spec: 'A counter component with increment and decrement buttons and state.' },
      assertions: [
        (output) => output.componentName === 'Counter',
        (output) => output.body.includes('useState'),
        (output) => output.body.includes('increment'),
        (output) => output.body.includes('decrement'),
        (output) => output.testStub.includes('fireEvent.click'),
      ],
    },
    {
      name: 'Modal dialog',
      input: { spec: 'A controlled modal dialog component taking isOpen, onClose, and children.' },
      assertions: [
        (output) => output.componentName === 'Modal',
        (output) => output.propsInterface.includes('isOpen'),
        (output) => output.propsInterface.includes('onClose'),
        (output) => output.body.includes('dialog'),
        (output) => output.testStub.includes('screen.getByRole'),
      ],
    },
    {
      name: 'Search input',
      input: { spec: 'A search input that accepts a query and an onChange callback.' },
      assertions: [
        (output) => output.componentName === 'SearchInput',
        (output) => output.propsInterface.includes('onChange'),
        (output) => output.body.includes('<input'),
        (output) => output.body.includes('type="search"'),
        (output) => output.testStub.includes('userEvent.type'),
      ],
    },
  ],
};
