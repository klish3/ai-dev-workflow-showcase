#!/usr/bin/env node
import { Command } from 'commander';
import { runA11yAudit } from '../index.js';

const program = new Command();

program
  .name('a11y-hook')
  .description('Pre-commit hook to audit staged .tsx files for accessibility.')
  .action(async () => {
    const apiKey = process.env.ANTHROPIC_API_KEY;
    if (!apiKey) {
      console.warn('ANTHROPIC_API_KEY is not set. Skipping a11y-prompt-hook.');
      process.exit(0);
    }
    
    // Check bypass
    if (process.env.SKIP_A11Y_HOOK === 'true') {
      const fs = require('fs');
      fs.mkdirSync('.a11y-hook', { recursive: true });
      fs.appendFileSync('.a11y-hook/bypass.log', `${new Date().toISOString()} - Bypass executed\\n`);
      process.exit(0);
    }
    
    const pass = await runA11yAudit(apiKey);
    process.exit(pass ? 0 : 1);
  });

program.parse(process.argv);
