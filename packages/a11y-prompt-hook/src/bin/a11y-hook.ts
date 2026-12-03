#!/usr/bin/env node
import { appendFileSync, mkdirSync } from 'node:fs';
import { createClient, hasCredentials } from '@tawanda/prompt-library';
import { Command } from 'commander';
import { auditFiles, renderOutcome, stagedTsxFiles } from '../index.js';

const program = new Command()
  .name('a11y-hook')
  .description('Pre-commit hook: audit staged .tsx files for accessibility and block on high or critical findings.')
  .argument('[files...]', 'files to audit instead of the staged .tsx files')
  .action(async (files: string[]) => {
    if (process.env['SKIP_A11Y_HOOK'] === 'true') {
      // Bypassing is allowed, but it leaves a trail.
      mkdirSync('.a11y-hook', { recursive: true });
      appendFileSync('.a11y-hook/bypass.log', `${new Date().toISOString()} bypassed\n`);
      console.warn('a11y-hook: bypassed with SKIP_A11Y_HOOK (logged to .a11y-hook/bypass.log).');
      return;
    }

    const targets = files.length > 0 ? files : stagedTsxFiles();
    if (targets.length === 0) return;

    // Fail open without credentials: contributors without a key can still commit.
    if (!hasCredentials()) {
      console.warn('a11y-hook: no Anthropic credentials found, skipping the accessibility audit.');
      return;
    }

    const outcome = await auditFiles(targets, { client: createClient() });
    console.log(renderOutcome(outcome));
    if (outcome.blocked) process.exitCode = 1;
  });

await program.parseAsync(process.argv);
