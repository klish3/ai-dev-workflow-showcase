import type { PromptClient } from './client.js';
import { runPrompt, type RunUsage } from './run.js';
import type { EvalCase, Prompt } from './types.js';

export type CheckResult = { readonly name: string; readonly passed: boolean };
export type Grade = { readonly passed: boolean; readonly checks: readonly CheckResult[] };

/** Runs every assertion and reports each one separately, so a failure says which property broke. */
export function grade<TOutput>(
  assertions: EvalCase<unknown, TOutput>['assertions'],
  output: TOutput,
): Grade {
  const checks = assertions.map((assertion) => {
    try {
      return { name: assertion.name, passed: assertion.check(output) };
    } catch {
      // An assertion that throws on an odd output has not passed.
      return { name: assertion.name, passed: false };
    }
  });
  return { passed: checks.every((check) => check.passed), checks };
}

export type SelfTestProblem = { readonly caseName: string; readonly problem: string };

/**
 * Offline check of the eval itself, with no model call. For every case the
 * reference output must pass all assertions (the graders accept a right answer)
 * and the counterexample must fail at least one (they reject a wrong one).
 * This says nothing about how the model performs.
 */
export function selfTest<TInput, TOutput>(prompt: Prompt<TInput, TOutput>): SelfTestProblem[] {
  const problems: SelfTestProblem[] = [];
  const report = (caseName: string, problem: string): void => {
    problems.push({ caseName, problem });
  };

  if (!/^\d+\.\d+\.\d+$/.test(prompt.version)) report('(prompt)', `version "${prompt.version}" is not semver`);
  if (prompt.evalCases.length < 3) report('(prompt)', 'fewer than three eval cases');
  const names = prompt.evalCases.map((evalCase) => evalCase.name);
  if (new Set(names).size !== names.length) report('(prompt)', 'eval case names are not unique');

  for (const evalCase of prompt.evalCases) {
    const input = prompt.inputSchema.safeParse(evalCase.input);
    if (!input.success) {
      report(evalCase.name, 'input does not match the input schema');
    } else if (prompt.renderUserMessage(input.data).trim() === '') {
      report(evalCase.name, 'rendered user message is empty');
    }

    if (evalCase.assertions.length === 0) report(evalCase.name, 'has no assertions');

    const reference = prompt.outputSchema.safeParse(evalCase.reference);
    if (!reference.success) {
      report(evalCase.name, 'reference does not match the output schema');
    } else {
      for (const check of grade(evalCase.assertions, reference.data).checks) {
        if (!check.passed) report(evalCase.name, `reference fails "${check.name}"`);
      }
    }

    const counterexample = prompt.outputSchema.safeParse(evalCase.counterexample);
    if (!counterexample.success) {
      report(evalCase.name, 'counterexample does not match the output schema');
    } else if (grade(evalCase.assertions, counterexample.data).passed) {
      report(evalCase.name, 'counterexample passes every assertion, so the assertions are too lenient');
    }
  }
  return problems;
}

/** A response that was produced and can be counted. Written to results.jsonl. */
export type ResultRow = {
  readonly promptId: string;
  readonly promptVersion: string;
  readonly caseName: string;
  readonly rep: number;
  /** `truncated` and `refused` rows are counted and shown but never averaged in as wrong answers. */
  readonly status: 'graded' | 'truncated' | 'refused';
  readonly passed: boolean | null;
  readonly checks: readonly CheckResult[];
  readonly model: string;
  readonly stopReason: string | null;
  readonly usage: RunUsage;
  readonly latencyMs: number;
  readonly output: unknown;
};

/** An attempt that produced nothing scorable. Written to errors.jsonl, never scored as a model failure. */
export type ErrorRow = {
  readonly promptId: string;
  readonly caseName: string;
  readonly rep: number;
  readonly failure: 'api_error' | 'invalid_output' | 'served_model_mismatch';
  readonly detail: string;
};

export type LiveSummary = {
  readonly promptId: string;
  readonly graded: number;
  readonly passed: number;
  readonly truncated: number;
  readonly refused: number;
  readonly errors: number;
  /** Null when nothing was graded: there is no score, which is different from a score of zero. */
  readonly passRate: number | null;
};

export type LiveOptions = {
  readonly client: PromptClient;
  readonly reps: number;
  readonly onResult: (row: ResultRow) => void;
  readonly onError: (row: ErrorRow) => void;
};

/** Runs every case `reps` times through `runPrompt`, the same path production uses. */
export async function runLive<TInput, TOutput>(
  prompt: Prompt<TInput, TOutput>,
  options: LiveOptions,
): Promise<LiveSummary> {
  const counts = { graded: 0, passed: 0, truncated: 0, refused: 0, errors: 0 };

  for (const evalCase of prompt.evalCases) {
    for (let rep = 1; rep <= options.reps; rep += 1) {
      const where = { promptId: prompt.id, caseName: evalCase.name, rep };
      const fail = (failure: ErrorRow['failure'], detail: string): void => {
        counts.errors += 1;
        options.onError({ ...where, failure, detail });
      };

      const started = performance.now();
      let result;
      try {
        result = await runPrompt(prompt, evalCase.input, { client: options.client });
      } catch (error) {
        fail('api_error', error instanceof Error ? error.message : String(error));
        continue;
      }
      const latencyMs = Math.round(performance.now() - started);

      // A score from a different model measures nothing about this prompt's configuration.
      if (result.servedModel !== result.requestedModel) {
        fail('served_model_mismatch', `asked for ${result.requestedModel}, served by ${result.servedModel}`);
        continue;
      }
      if (result.status === 'invalid') {
        fail('invalid_output', result.detail);
        continue;
      }

      const base = {
        promptId: prompt.id,
        promptVersion: prompt.version,
        caseName: evalCase.name,
        rep,
        model: result.servedModel,
        stopReason: result.stopReason,
        usage: result.usage,
        latencyMs,
      };
      if (result.status === 'ok') {
        const graded = grade(evalCase.assertions, result.output);
        counts.graded += 1;
        if (graded.passed) counts.passed += 1;
        options.onResult({ ...base, status: 'graded', passed: graded.passed, checks: graded.checks, output: result.output });
      } else {
        counts[result.status] += 1;
        options.onResult({ ...base, status: result.status, passed: null, checks: [], output: null });
      }
    }
  }

  return {
    promptId: prompt.id,
    ...counts,
    passRate: counts.graded === 0 ? null : counts.passed / counts.graded,
  };
}
