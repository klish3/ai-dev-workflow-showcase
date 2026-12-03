@AGENTS.md

## Claude Code

- `.claude/settings.json` pre-approves the offline pnpm scripts, asks before any
  `pnpm eval ... --live`, and denies reading `.env` files.
- A `PostToolUse` hook (`.claude/hooks/any-scan.mjs`) runs the offline `any`
  scan on each `.ts` or `.tsx` file you edit. If it reports a finding, fix the
  type; do not add a suppression comment.
- Skills: `/add-prompt` for creating or changing a prompt with its eval cases,
  `/run-evals` for running evals and reading the results.
- Personal overrides go in `.claude/settings.local.json` or `CLAUDE.local.md`;
  both are git-ignored.
