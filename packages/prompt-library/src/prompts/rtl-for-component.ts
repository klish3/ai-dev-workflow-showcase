import { z } from 'zod';
import { DEFAULT_MAX_TOKENS } from '../model.js';
import type { Prompt } from '../types.js';

const inputSchema = z.object({
  sourceCode: z.string().min(1).describe('Source of one React component module.'),
});

const outputSchema = z.object({
  testSuite: z.string().describe('Complete test file for the component.'),
});

type Input = z.infer<typeof inputSchema>;
type Output = z.infer<typeof outputSchema>;

const roleQuery = /screen\.(get|find|query)(All)?ByRole/;
const interaction = /(userEvent|user)\.(click|type|keyboard|tab)|fireEvent\./;

export const rtlForComponent: Prompt<Input, Output> = {
  id: 'test/rtl-for-component',
  version: '2.0.0',
  description: 'Writes a React Testing Library test file for a component.',
  inputSchema,
  outputSchema,
  systemPrompt: [
    'You write test files for React components using Vitest and React Testing Library. The tests run in CI on every pull request, so a test that breaks when the markup is refactored but behaviour is unchanged costs the team time.',
    'Test what a user can observe: what is rendered, and what happens when they interact. Find elements the way a user or assistive technology would, by role and accessible name, and reach for `container.querySelector`, class names or test IDs only if the component offers nothing else. Use `@testing-library/user-event` for interaction.',
    'Cover each behaviour the component actually has, including what its props change. Do not invent behaviour to test: a component with no handlers gets no interaction tests.',
    'Import the component from a sibling file named after it.',
  ].join('\n\n'),
  renderUserMessage: (input) => `Component under test:\n\n${input.sourceCode}`,
  modelConfig: { maxTokens: DEFAULT_MAX_TOKENS, effort: 'high' },
  evalCases: [
    {
      name: 'button with a click handler',
      input: {
        sourceCode:
          'export function Button({ children, onClick }: { children: React.ReactNode; onClick: () => void }) {\n  return <button type="button" onClick={onClick}>{children}</button>;\n}',
      },
      reference: {
        testSuite: [
          "import { render, screen } from '@testing-library/react';",
          "import userEvent from '@testing-library/user-event';",
          "import { describe, expect, it, vi } from 'vitest';",
          "import { Button } from './Button';",
          '',
          "describe('Button', () => {",
          "  it('renders its children as the accessible name', () => {",
          '    render(<Button onClick={() => {}}>Save</Button>);',
          "    expect(screen.getByRole('button', { name: 'Save' })).toBeVisible();",
          '  });',
          '',
          "  it('calls onClick when clicked', async () => {",
          '    const onClick = vi.fn();',
          '    render(<Button onClick={onClick}>Save</Button>);',
          "    await userEvent.click(screen.getByRole('button', { name: 'Save' }));",
          '    expect(onClick).toHaveBeenCalledOnce();',
          '  });',
          '});',
        ].join('\n'),
      },
      counterexample: {
        testSuite: [
          "import { render } from '@testing-library/react';",
          "import { Button } from './Button';",
          '',
          "it('renders', () => {",
          '  const { container } = render(<Button onClick={() => {}}>Save</Button>);',
          "  expect(container.querySelector('button')).not.toBeNull();",
          '});',
        ].join('\n'),
      },
      assertions: [
        { name: 'imports React Testing Library', check: (o) => o.testSuite.includes('@testing-library/react') },
        { name: 'queries by role', check: (o) => roleQuery.test(o.testSuite) },
        { name: 'exercises the click handler', check: (o) => interaction.test(o.testSuite) },
        { name: 'does not query the DOM directly', check: (o) => !o.testSuite.includes('querySelector') },
      ],
    },
    {
      name: 'toggle exposing pressed state',
      input: {
        sourceCode: [
          "import { useState } from 'react';",
          '',
          'export function MuteToggle() {',
          '  const [muted, setMuted] = useState(false);',
          '  return (',
          '    <button type="button" aria-pressed={muted} onClick={() => setMuted((m) => !m)}>',
          '      Mute',
          '    </button>',
          '  );',
          '}',
        ].join('\n'),
      },
      reference: {
        testSuite: [
          "import { render, screen } from '@testing-library/react';",
          "import userEvent from '@testing-library/user-event';",
          "import { expect, it } from 'vitest';",
          "import { MuteToggle } from './MuteToggle';",
          '',
          "it('starts unpressed and toggles on click', async () => {",
          '  render(<MuteToggle />);',
          "  const toggle = screen.getByRole('button', { name: 'Mute' });",
          "  expect(toggle).toHaveAttribute('aria-pressed', 'false');",
          '  await userEvent.click(toggle);',
          "  expect(toggle).toHaveAttribute('aria-pressed', 'true');",
          '});',
        ].join('\n'),
      },
      counterexample: {
        testSuite: [
          "import { render, screen } from '@testing-library/react';",
          "import { MuteToggle } from './MuteToggle';",
          '',
          "it('renders a button', () => {",
          '  render(<MuteToggle />);',
          "  expect(screen.getByRole('button')).toBeVisible();",
          '});',
        ].join('\n'),
      },
      assertions: [
        { name: 'queries by role', check: (o) => roleQuery.test(o.testSuite) },
        { name: 'clicks the toggle', check: (o) => interaction.test(o.testSuite) },
        { name: 'checks the pressed state', check: (o) => /aria-pressed|pressed:/.test(o.testSuite) },
      ],
    },
    {
      name: 'static heading has nothing to click',
      input: {
        sourceCode:
          'export function PageTitle({ text }: { text: string }) {\n  return <h1>{text}</h1>;\n}',
      },
      reference: {
        testSuite: [
          "import { render, screen } from '@testing-library/react';",
          "import { expect, it } from 'vitest';",
          "import { PageTitle } from './PageTitle';",
          '',
          "it('renders the text as a level one heading', () => {",
          '  render(<PageTitle text="Billing" />);',
          "  expect(screen.getByRole('heading', { level: 1, name: 'Billing' })).toBeVisible();",
          '});',
        ].join('\n'),
      },
      counterexample: {
        testSuite: [
          "import { render, screen } from '@testing-library/react';",
          "import userEvent from '@testing-library/user-event';",
          "import { PageTitle } from './PageTitle';",
          '',
          "it('handles clicks', async () => {",
          '  render(<PageTitle text="Billing" />);',
          "  await userEvent.click(screen.getByText('Billing'));",
          '});',
        ].join('\n'),
      },
      assertions: [
        { name: 'queries the heading by role', check: (o) => /ByRole\(\s*['"]heading['"]/.test(o.testSuite) },
        { name: 'invents no interaction', check: (o) => !interaction.test(o.testSuite) },
      ],
    },
  ],
};
