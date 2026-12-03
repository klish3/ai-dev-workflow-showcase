#!/usr/bin/env node
import { writeFileSync } from 'node:fs';
import { createClient, hasCredentials } from '@tawanda/prompt-library';
import { Command, Option } from 'commander';
import { classifyUsages, renderMarkdown, scanForAny, type AnyReport } from '../index.js';

/**
 * 0  nothing that the --fail-on policy objects to
 * 1  the policy was violated
 * 2  usage or configuration error (bad path, no credentials)
 * 3  classification was incomplete, so the result is not a verdict either way
 */
const EXIT_POLICY = 1;
const EXIT_USAGE = 2;
const EXIT_INCOMPLETE = 3;

type Options = {
  classify: boolean;
  format: 'markdown' | 'json';
  report?: string;
  failOn: 'lazy' | 'any' | 'never';
};

const program = new Command()
  .name('any-sentinel')
  .description('Find every `any` in TypeScript sources and classify each as a legitimate escape or a lazy one.')
  .argument('[paths...]', 'files or directories to scan', ['.'])
  .option('--no-classify', 'only list usages; no model call, no credentials needed')
  .addOption(new Option('-f, --format <format>', 'report format').choices(['markdown', 'json']).default('markdown'))
  .option('-r, --report <file>', 'write the report to a file instead of stdout')
  .addOption(
    new Option('--fail-on <policy>', 'what makes the exit code non-zero').choices(['lazy', 'any', 'never']).default('lazy'),
  )
  .action(async (paths: string[], options: Options) => {
    let usages;
    try {
      usages = scanForAny(paths);
    } catch (error) {
      console.error(`any-sentinel: ${error instanceof Error ? error.message : String(error)}`);
      process.exit(EXIT_USAGE);
    }

    let reports: AnyReport[] | null = null;
    if (options.classify && usages.length > 0) {
      if (!hasCredentials()) {
        console.error('any-sentinel: no Anthropic credentials found. Set ANTHROPIC_API_KEY, or pass --no-classify.');
        process.exit(EXIT_USAGE);
      }
      reports = await classifyUsages(usages, { client: createClient() });
    }

    const output =
      options.format === 'json'
        ? `${JSON.stringify(reports ?? usages, null, 2)}\n`
        : renderMarkdown(usages, options.classify ? (reports ?? []) : null);
    if (options.report === undefined) process.stdout.write(output);
    else writeFileSync(options.report, output);

    if (options.failOn === 'any' && usages.length > 0) process.exit(EXIT_POLICY);
    if (reports?.some((report) => report.classification === 'lazy') === true && options.failOn === 'lazy') {
      process.exit(EXIT_POLICY);
    }
    if (reports?.some((report) => report.classification === 'unclassified') === true) process.exit(EXIT_INCOMPLETE);
  });

await program.parseAsync(process.argv);
