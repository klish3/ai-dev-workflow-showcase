import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { grade, registry, runLive, selfTest, type ErrorRow, type Prompt, type ResultRow } from '../src/index.js';
import { fakeClient } from './helpers.js';

const inputSchema = z.object({ word: z.string().min(1) });
const outputSchema = z.object({ shout: z.string() });
type Input = z.infer<typeof inputSchema>;
type Output = z.infer<typeof outputSchema>;

const isUpper = { name: 'is upper case', check: (o: Output) => o.shout === o.shout.toUpperCase() };
const nonEmpty = { name: 'is not empty', check: (o: Output) => o.shout.length > 0 };

function promptWith(evalCases: Prompt<Input, Output>['evalCases']): Prompt<Input, Output> {
  return {
    id: 'test/shout',
    version: '1.0.0',
    description: 'Upper-cases a word.',
    inputSchema,
    outputSchema,
    systemPrompt: 'Upper-case the word.',
    renderUserMessage: (input) => `Word: ${input.word}`,
    modelConfig: { maxTokens: 4000, effort: 'low' },
    evalCases,
  };
}

const goodCase = (name: string) => ({
  name,
  input: { word: 'hi' },
  reference: { shout: 'HI' },
  counterexample: { shout: 'hi' },
  assertions: [isUpper, nonEmpty],
});
const sound = promptWith([goodCase('a'), goodCase('b'), goodCase('c')]);

describe('grade', () => {
  it('reports each assertion separately', () => {
    expect(grade([isUpper, nonEmpty], { shout: 'hi' })).toEqual({
      passed: false,
      checks: [
        { name: 'is upper case', passed: false },
        { name: 'is not empty', passed: true },
      ],
    });
  });

  it('counts an assertion that throws as failed', () => {
    const throws = { name: 'throws', check: (): boolean => { throw new Error('boom'); } };
    expect(grade([throws], { shout: 'HI' }).passed).toBe(false);
  });
});

describe('selfTest', () => {
  it('finds no problems in any registered prompt', () => {
    for (const prompt of registry) {
      expect(prompt.selfTest(), prompt.id).toEqual([]);
    }
  });

  it('accepts a sound prompt', () => {
    expect(selfTest(sound)).toEqual([]);
  });

  it('rejects a counterexample the assertions let through', () => {
    const lenient = promptWith([
      goodCase('a'),
      goodCase('b'),
      { ...goodCase('c'), counterexample: { shout: 'WRONG WORD' } },
    ]);
    expect(selfTest(lenient)).toEqual([
      { caseName: 'c', problem: 'counterexample passes every assertion, so the assertions are too lenient' },
    ]);
  });

  it('rejects a reference that fails an assertion', () => {
    const broken = promptWith([goodCase('a'), goodCase('b'), { ...goodCase('c'), reference: { shout: 'hi' } }]);
    expect(selfTest(broken)).toEqual([{ caseName: 'c', problem: 'reference fails "is upper case"' }]);
  });

  it('rejects an input the schema would refuse', () => {
    const badInput = promptWith([goodCase('a'), goodCase('b'), { ...goodCase('c'), input: { word: '' } }]);
    expect(selfTest(badInput)).toEqual([{ caseName: 'c', problem: 'input does not match the input schema' }]);
  });

  it('rejects too few or duplicated cases', () => {
    const problems = selfTest(promptWith([goodCase('a'), goodCase('a')])).map((entry) => entry.problem);
    expect(problems).toContain('fewer than three eval cases');
    expect(problems).toContain('eval case names are not unique');
  });
});

describe('runLive', () => {
  function collect() {
    const results: ResultRow[] = [];
    const errors: ErrorRow[] = [];
    return { results, errors, onResult: (row: ResultRow) => results.push(row), onError: (row: ErrorRow) => errors.push(row) };
  }

  it('grades every case and rep', async () => {
    const { client, create } = fakeClient((call) => ({ text: call === 0 ? '{"shout":"hi"}' : '{"shout":"HI"}' }));
    const sink = collect();
    const summary = await runLive(sound, { client, reps: 2, ...sink });

    expect(create).toHaveBeenCalledTimes(6);
    expect(summary).toMatchObject({ graded: 6, passed: 5, errors: 0, truncated: 0, refused: 0 });
    expect(summary.passRate).toBeCloseTo(5 / 6);
    expect(sink.results[0]).toMatchObject({ caseName: 'a', rep: 1, status: 'graded', passed: false });
    expect(sink.results[0]?.checks).toContainEqual({ name: 'is upper case', passed: false });
  });

  it('keeps truncations and refusals out of the pass rate', async () => {
    const replies = [
      { text: '{"shout":"HI"}' },
      { text: '{"sh', stopReason: 'max_tokens' },
      { text: 'no', stopReason: 'refusal' },
    ];
    const { client } = fakeClient((call) => replies[call] ?? { text: '{"shout":"HI"}' });
    const sink = collect();
    const summary = await runLive(sound, { client, reps: 1, ...sink });

    expect(summary).toMatchObject({ graded: 1, passed: 1, truncated: 1, refused: 1, errors: 0, passRate: 1 });
    expect(sink.results.map((row) => row.status)).toEqual(['graded', 'truncated', 'refused']);
    expect(sink.results[1]?.passed).toBeNull();
  });

  it('records API failures as errors, never as failed answers', async () => {
    const { client } = fakeClient((call) => (call === 1 ? new Error('529 overloaded') : { text: '{"shout":"HI"}' }));
    const sink = collect();
    const summary = await runLive(sound, { client, reps: 1, ...sink });

    expect(summary).toMatchObject({ graded: 2, passed: 2, errors: 1, passRate: 1 });
    expect(sink.errors).toEqual([
      { promptId: 'test/shout', caseName: 'b', rep: 1, failure: 'api_error', detail: '529 overloaded' },
    ]);
  });

  it('refuses to score a response served by a different model', async () => {
    const { client } = fakeClient(() => ({ text: '{"shout":"HI"}', model: 'claude-opus-5' }));
    const sink = collect();
    const summary = await runLive(sound, { client, reps: 1, ...sink });

    expect(summary).toMatchObject({ graded: 0, errors: 3, passRate: null });
    expect(sink.errors[0]?.failure).toBe('served_model_mismatch');
  });

  it('records schema-breaking output as an error', async () => {
    const { client } = fakeClient(() => ({ text: '{"whisper":"hi"}' }));
    const sink = collect();
    const summary = await runLive(sound, { client, reps: 1, ...sink });
    expect(summary.errors).toBe(3);
    expect(sink.errors[0]?.failure).toBe('invalid_output');
  });
});
