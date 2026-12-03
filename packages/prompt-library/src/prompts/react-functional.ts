import { z } from 'zod';
import { DEFAULT_MAX_TOKENS } from '../model.js';
import type { Prompt } from '../types.js';

const inputSchema = z.object({
  spec: z.string().min(1).describe('What the component should do, including its name.'),
});

const outputSchema = z.object({
  componentName: z.string().describe('PascalCase name of the component.'),
  propsInterface: z
    .string()
    .describe('TypeScript source of the props interface, named <ComponentName>Props.'),
  body: z
    .string()
    .describe('Complete module source: imports, the props interface, and the exported component.'),
  testStub: z.string().describe('A Vitest and React Testing Library test file for the component.'),
});

type Input = z.infer<typeof inputSchema>;
type Output = z.infer<typeof outputSchema>;

/** Matches `any` used as a type, not the word inside an identifier or string. */
const anyType = /(:\s*any\b|\bas\s+any\b|<any>|\bany\[\])/;

export const reactFunctional: Prompt<Input, Output> = {
  id: 'component/react-functional',
  version: '2.0.0',
  description: 'Generates a React 19 function component, its props interface and a test file from a spec.',
  inputSchema,
  outputSchema,
  systemPrompt: [
    'You write React 19 function components in strict TypeScript for a product team that reviews every generated file before merging it.',
    'Given a spec, produce the component as a named export, a props interface named after the component with a Props suffix, and a test file.',
    'The team cares about three things. Types are precise: no `any`, and props that are optional in the spec are optional in the interface. Markup is accessible: native elements over ARIA where one exists, images carry alt text, and form controls have labels. Tests use Vitest and React Testing Library and query by role or label, the way a user finds things, so they survive refactors.',
    'Use the component name the spec gives. If the spec leaves a detail open, choose the simplest reading and do not add features it did not ask for.',
  ].join('\n\n'),
  renderUserMessage: (input) => `Component spec:\n\n${input.spec}`,
  modelConfig: { maxTokens: DEFAULT_MAX_TOKENS, effort: 'high' },
  evalCases: [
    {
      name: 'primary button',
      input: {
        spec: 'A component named Button: a primary button that takes an onClick handler and children.',
      },
      reference: {
        componentName: 'Button',
        propsInterface:
          'export interface ButtonProps {\n  onClick: () => void;\n  children: React.ReactNode;\n}',
        body: [
          "import type React from 'react';",
          '',
          'export interface ButtonProps {',
          '  onClick: () => void;',
          '  children: React.ReactNode;',
          '}',
          '',
          'export function Button({ onClick, children }: ButtonProps) {',
          '  return (',
          '    <button type="button" className="button button--primary" onClick={onClick}>',
          '      {children}',
          '    </button>',
          '  );',
          '}',
        ].join('\n'),
        testStub: [
          "import { render, screen } from '@testing-library/react';",
          "import userEvent from '@testing-library/user-event';",
          "import { expect, test, vi } from 'vitest';",
          "import { Button } from './Button';",
          '',
          "test('calls onClick when pressed', async () => {",
          '  const onClick = vi.fn();',
          '  render(<Button onClick={onClick}>Save</Button>);',
          "  await userEvent.click(screen.getByRole('button', { name: 'Save' }));",
          '  expect(onClick).toHaveBeenCalledOnce();',
          '});',
        ].join('\n'),
      },
      counterexample: {
        componentName: 'Button',
        propsInterface: 'export interface ButtonProps {\n  onClick: any;\n  children: any;\n}',
        body: 'export function Button(props: any) {\n  return <div onClick={props.onClick}>{props.children}</div>;\n}',
        testStub: "test('renders', () => {});",
      },
      assertions: [
        { name: 'uses the name from the spec', check: (o) => o.componentName === 'Button' },
        {
          name: 'props cover onClick and children',
          check: (o) => o.propsInterface.includes('onClick') && o.propsInterface.includes('children'),
        },
        { name: 'exports a named function', check: (o) => /export\s+function\s+Button\b/.test(o.body) },
        { name: 'renders a native button', check: (o) => o.body.includes('<button') },
        { name: 'no any types', check: (o) => !anyType.test(o.body) && !anyType.test(o.propsInterface) },
        { name: 'test queries by role', check: (o) => /screen\.(get|find|query)(All)?ByRole/.test(o.testStub) },
      ],
    },
    {
      name: 'user card with avatar',
      input: {
        spec: 'A component named UserCard that shows a user avatar image from avatarUrl, their name and their email.',
      },
      reference: {
        componentName: 'UserCard',
        propsInterface:
          'export interface UserCardProps {\n  avatarUrl: string;\n  name: string;\n  email: string;\n}',
        body: [
          'export interface UserCardProps {',
          '  avatarUrl: string;',
          '  name: string;',
          '  email: string;',
          '}',
          '',
          'export function UserCard({ avatarUrl, name, email }: UserCardProps) {',
          '  return (',
          '    <article className="user-card">',
          '      <img src={avatarUrl} alt={`Avatar of ${name}`} />',
          '      <h2>{name}</h2>',
          '      <a href={`mailto:${email}`}>{email}</a>',
          '    </article>',
          '  );',
          '}',
        ].join('\n'),
        testStub: [
          "import { render, screen } from '@testing-library/react';",
          "import { expect, test } from 'vitest';",
          "import { UserCard } from './UserCard';",
          '',
          "test('shows the name, email and a described avatar', () => {",
          '  render(<UserCard avatarUrl="/a.png" name="Ada" email="ada@example.com" />);',
          "  expect(screen.getByRole('img', { name: /ada/i })).toBeVisible();",
          "  expect(screen.getByRole('heading', { name: 'Ada' })).toBeVisible();",
          "  expect(screen.getByRole('link', { name: 'ada@example.com' })).toBeVisible();",
          '});',
        ].join('\n'),
      },
      counterexample: {
        componentName: 'UserCard',
        propsInterface:
          'export interface UserCardProps {\n  avatarUrl: string;\n  name: string;\n  email: string;\n}',
        body: 'export function UserCard({ avatarUrl, name, email }: UserCardProps) {\n  return <div><img src={avatarUrl} /><p>{name}</p><p>{email}</p></div>;\n}',
        testStub: "test('renders', () => { render(<UserCard avatarUrl=\"\" name=\"\" email=\"\" />); });",
      },
      assertions: [
        { name: 'uses the name from the spec', check: (o) => o.componentName === 'UserCard' },
        {
          name: 'props cover all three fields',
          check: (o) => ['avatarUrl', 'name', 'email'].every((field) => o.propsInterface.includes(field)),
        },
        { name: 'image has alt text', check: (o) => /<img\b[^>]*\balt=/.test(o.body) },
        { name: 'no any types', check: (o) => !anyType.test(o.body) && !anyType.test(o.propsInterface) },
      ],
    },
    {
      name: 'stateful counter',
      input: {
        spec: 'A component named Counter that shows a count starting at 0 with one button to increment it and one to decrement it.',
      },
      reference: {
        componentName: 'Counter',
        propsInterface: 'export interface CounterProps {}',
        body: [
          "import { useState } from 'react';",
          '',
          'export interface CounterProps {}',
          '',
          'export function Counter(_props: CounterProps) {',
          '  const [count, setCount] = useState(0);',
          '  return (',
          '    <div>',
          '      <output aria-live="polite">{count}</output>',
          '      <button type="button" onClick={() => setCount((c) => c - 1)}>Decrement</button>',
          '      <button type="button" onClick={() => setCount((c) => c + 1)}>Increment</button>',
          '    </div>',
          '  );',
          '}',
        ].join('\n'),
        testStub: [
          "import { render, screen } from '@testing-library/react';",
          "import userEvent from '@testing-library/user-event';",
          "import { expect, test } from 'vitest';",
          "import { Counter } from './Counter';",
          '',
          "test('increments and decrements', async () => {",
          '  render(<Counter />);',
          "  await userEvent.click(screen.getByRole('button', { name: 'Increment' }));",
          "  expect(screen.getByRole('status')).toHaveTextContent('1');",
          "  await userEvent.click(screen.getByRole('button', { name: 'Decrement' }));",
          "  expect(screen.getByRole('status')).toHaveTextContent('0');",
          '});',
        ].join('\n'),
      },
      counterexample: {
        componentName: 'Counter',
        propsInterface: 'export interface CounterProps {}',
        body: 'let count = 0;\nexport function Counter() {\n  return <div onClick={() => { count += 1; }}>{count}</div>;\n}',
        testStub: "test('renders', () => { render(<Counter />); });",
      },
      assertions: [
        { name: 'uses the name from the spec', check: (o) => o.componentName === 'Counter' },
        { name: 'holds state with useState', check: (o) => o.body.includes('useState') },
        { name: 'has two buttons', check: (o) => (o.body.match(/<button\b/g) ?? []).length >= 2 },
        {
          name: 'test performs a click',
          check: (o) => /(userEvent|user)\.click|fireEvent\.click/.test(o.testStub),
        },
      ],
    },
  ],
};
