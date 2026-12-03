#!/usr/bin/env node
// PostToolUse hook for Edit and Write: runs the repository's own offline `any`
// scan on the file that was just changed. Exit 2 hands the report back to the
// agent so it fixes the type in the same turn. Anything that stops the scan
// from running (dependencies not installed, unreadable input) exits 0: a hook
// that fails closed on a fresh clone gets disabled.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = process.env.CLAUDE_PROJECT_DIR ?? process.cwd();
const tsx = join(root, 'node_modules', '.bin', 'tsx');
const sentinel = join(root, 'packages', 'any-sentinel', 'src', 'bin', 'any-sentinel.ts');

function editedFile() {
  try {
    const event = JSON.parse(readFileSync(0, 'utf8'));
    const path = event?.tool_input?.file_path;
    return typeof path === 'string' ? path : null;
  } catch {
    return null;
  }
}

const file = editedFile();
const inScope =
  file !== null &&
  /\.tsx?$/.test(file) &&
  !/[\\/](node_modules|dist|fixtures)[\\/]/.test(file) &&
  existsSync(file);

if (!inScope || !existsSync(tsx)) process.exit(0);

const scan = spawnSync(tsx, [sentinel, '--no-classify', '--fail-on', 'any', file], {
  cwd: root,
  encoding: 'utf8',
  timeout: 20_000,
});

// Exit status 1 is the scanner's "policy violated". Every other outcome is not a verdict.
if (scan.status !== 1) process.exit(0);

process.stderr.write(
  `${scan.stdout}\nThis repository does not allow \`any\` (docs/house-style.md, HS-2). ` +
    'Replace it with `unknown` plus narrowing, a generic, or a specific type.\n',
);
process.exit(2);
