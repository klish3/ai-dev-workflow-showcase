#!/usr/bin/env node
import { appendFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { Command, InvalidArgumentError } from 'commander';
import { createClient, hasCredentials } from '../client.js';
import type { LiveSummary } from '../eval.js';
import { registry, type RegisteredPrompt } from '../registry.js';

/** 0 pass, 1 quality below threshold or graders broken, 2 usage or infrastructure problem. */
const EXIT_FAILED = 1;
const EXIT_INFRA = 2;

type Options = {
  all?: boolean;
  offline?: boolean;
  live?: boolean;
  reps: number;
  threshold: number;
  out: string;
};

function positiveInt(value: string): number {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 1) throw new InvalidArgumentError('must be a positive integer');
  return parsed;
}

function fraction(value: string): number {
  const parsed = Number(value);
  if (Number.isNaN(parsed) || parsed < 0 || parsed > 1) throw new InvalidArgumentError('must be between 0 and 1');
  return parsed;
}

function select(promptId: string | undefined, all: boolean): RegisteredPrompt[] {
  if (all) return [...registry];
  const found = registry.find((prompt) => prompt.id === promptId);
  if (!found) {
    console.error(promptId === undefined ? 'Give a prompt id or --all.' : `No prompt with id "${promptId}".`);
    console.error(`Known ids:\n${registry.map((prompt) => `  ${prompt.id}`).join('\n')}`);
    process.exit(EXIT_INFRA);
  }
  return [found];
}

function runOffline(prompts: RegisteredPrompt[]): number {
  let broken = 0;
  for (const prompt of prompts) {
    const problems = prompt.selfTest();
    if (problems.length === 0) {
      console.log(`ok    ${prompt.id}@${prompt.version} (${prompt.caseCount} cases)`);
      continue;
    }
    broken += 1;
    console.log(`FAIL  ${prompt.id}@${prompt.version}`);
    for (const { caseName, problem } of problems) console.log(`        ${caseName}: ${problem}`);
  }
  console.log(
    broken === 0
      ? '\nGraders verified: every reference passes and every counterexample is rejected. No model was called.'
      : `\n${broken} prompt(s) have broken eval cases.`,
  );
  return broken === 0 ? 0 : EXIT_FAILED;
}

async function runLiveMode(prompts: RegisteredPrompt[], options: Options): Promise<number> {
  if (!hasCredentials()) {
    console.error('No Anthropic credentials found. Set ANTHROPIC_API_KEY, or use --offline.');
    return EXIT_INFRA;
  }
  const calls = prompts.reduce((sum, prompt) => sum + prompt.caseCount, 0) * options.reps;
  const outDir = join(options.out, new Date().toISOString().replaceAll(':', '-'));
  mkdirSync(outDir, { recursive: true });
  const write = (file: string, row: unknown): void => {
    appendFileSync(join(outDir, file), `${JSON.stringify(row)}\n`);
  };
  console.log(`Live eval: ${calls} model calls. Rows go to ${outDir}\n`);

  const client = createClient();
  const summaries: LiveSummary[] = [];
  for (const prompt of prompts) {
    const summary = await prompt.runLive({
      client,
      reps: options.reps,
      onResult: (row) => {
        write('results.jsonl', row);
        const failed = row.checks.filter((check) => !check.passed).map((check) => check.name);
        const label = row.status === 'graded' ? (row.passed === true ? 'pass' : 'FAIL') : row.status;
        console.log(`  ${label.padEnd(9)} ${row.promptId} / ${row.caseName} #${row.rep}${failed.length > 0 ? ` (${failed.join('; ')})` : ''}`);
      },
      onError: (row) => {
        write('errors.jsonl', row);
        console.log(`  error     ${row.promptId} / ${row.caseName} #${row.rep}: ${row.failure}: ${row.detail}`);
      },
    });
    summaries.push(summary);
  }

  console.log('\nprompt                           pass rate   graded  truncated  refused  errors');
  for (const summary of summaries) {
    const rate = summary.passRate === null ? 'n/a' : `${(summary.passRate * 100).toFixed(0)}%`;
    console.log(
      `${summary.promptId.padEnd(32)} ${rate.padEnd(11)} ${String(summary.graded).padEnd(7)} ${String(summary.truncated).padEnd(10)} ${String(summary.refused).padEnd(8)} ${summary.errors}`,
    );
  }
  const graded = summaries.reduce((sum, summary) => sum + summary.graded, 0);
  if (graded > 0) {
    // Rough half-width of a 95% interval on a pass rate at this sample size.
    console.log(`\nWith ${graded} graded runs, differences under about ±${Math.round(100 / Math.sqrt(graded))} points are noise.`);
  }

  // Infrastructure problems are reported as such, not folded into the score.
  if (summaries.some((summary) => summary.errors > 0 || summary.passRate === null)) return EXIT_INFRA;
  const below = summaries.filter((summary) => (summary.passRate ?? 0) < options.threshold);
  for (const summary of below) console.log(`Below threshold ${options.threshold}: ${summary.promptId}`);
  return below.length === 0 ? 0 : EXIT_FAILED;
}

const program = new Command()
  .name('eval')
  .description('Evaluate prompts in the library. --offline checks the graders; --live calls the model.')
  .argument('[prompt-id]', 'id of one prompt, for example a11y/component-audit')
  .option('--all', 'evaluate every prompt')
  .option('--offline', 'check references and counterexamples against the assertions; no network')
  .option('--live', 'call the model for every case; spends API credit')
  .option('--reps <n>', 'live runs per case', positiveInt, 1)
  .option('--threshold <rate>', 'minimum live pass rate per prompt, 0 to 1', fraction, 0.8)
  .option('--out <dir>', 'directory for live result files', 'eval-results')
  .action(async (promptId: string | undefined, options: Options) => {
    if (options.offline === options.live) {
      console.error('Choose exactly one of --offline or --live.');
      process.exit(EXIT_INFRA);
    }
    const prompts = select(promptId, options.all === true);
    process.exit(options.offline === true ? runOffline(prompts) : await runLiveMode(prompts, options));
  });

await program.parseAsync(process.argv);
