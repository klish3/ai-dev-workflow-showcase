# House style

The review bot checks the lines a pull request adds against these rules, and
cites the rule ID in each finding. It reads this file from the base branch, so
a change to the rules takes effect for pull requests opened after it merges.

Rules that a linter or the compiler already enforces are not repeated here.
This file is for the conventions that need judgement.

## Rules

**HS-1 Named exports only.** No `export default`. Named exports keep imports
greppable and survive renames.

**HS-2 No `any`.** Use `unknown` and narrow it, a generic, or a specific type.
CI rejects every `any` in package sources and there is no exception list.

**HS-3 No `console.log` in library code.** Files under `src/` that are not under
`src/bin/` return data or throw. Only CLI entry points write to the terminal.

**HS-4 Every model call goes through `runPrompt`.** Do not construct a request
to the Anthropic API anywhere else. One call path is what makes the eval a test
of what ships.

**HS-5 Handle every `runPrompt` status.** A result that is not `ok` (refused,
truncated, invalid) must not be treated as an empty or clean answer.

**HS-6 A prompt change comes with its eval cases.** A new or edited prompt adds
or updates cases, each with a reference output and a counterexample, and bumps
the prompt's version.

**HS-7 Model output is untrusted.** Text a model wrote is validated against a
schema before use and sanitised before it is posted anywhere a person or
another system will read it.

**HS-8 Comments say why.** A comment explains a constraint or a decision the
code cannot show. Comments that restate the code are removed.

**HS-9 No secrets or personal data in code, fixtures or eval cases.**

## Severity

- `critical`: leaks a secret, or makes a check report success when it did not run.
- `high`: breaks a rule in a way that changes behaviour (HS-4, HS-5, HS-7).
- `medium`: breaks a rule without changing behaviour (HS-1, HS-2, HS-3, HS-6).
- `low`: HS-8.
