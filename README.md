# AI dev workflow showcase

Four small TypeScript packages that put a language model inside ordinary
engineering workflows (a CLI, a pre-commit hook, a pull request check) and
treat the prompts behind them as code: typed, versioned, and tested.

The claim this repository makes is narrow. A prompt that ships should have a
typed input, a schema-constrained output, a version, and eval cases, and every
tool that uses it should call the model through one function. The code here is
a working example of that, small enough to read in an afternoon.

## Packages

| Package | What it does |
|---|---|
| [`@tawanda/prompt-library`](./packages/prompt-library) | Eight prompts, the single model-call function `runPrompt`, and the eval runner |
| [`@tawanda/any-sentinel`](./packages/any-sentinel) | CLI that finds every `any` in TypeScript sources and classifies each as a legitimate escape or a lazy one |
| [`@tawanda/a11y-prompt-hook`](./packages/a11y-prompt-hook) | Pre-commit CLI that audits staged `.tsx` files for accessibility and blocks on high or critical findings |
| [`@tawanda/pr-review-bot`](./packages/pr-review-bot) | GitHub Action that reviews the lines a pull request adds against [`docs/house-style.md`](./docs/house-style.md) and posts one summary comment |

## Quick start

Needs Node 22.13 or later. The pnpm version is pinned in `package.json`;
`corepack enable` provides it.

```bash
git clone https://github.com/klish3/ai-dev-workflow-showcase.git
cd ai-dev-workflow-showcase
corepack enable
pnpm install
pnpm check
```

`pnpm check` builds, lints, typechecks, runs the tests, checks the eval graders
and scans for `any`. None of it calls a model or needs an API key.

| Command | Purpose |
|---|---|
| `pnpm build` | Compile every package to `dist/` |
| `pnpm lint` | ESLint with type-aware rules |
| `pnpm typecheck` | `tsc --noEmit` over sources and tests |
| `pnpm test` | Vitest across all packages |
| `pnpm eval --all --offline` | Check the eval graders (no network) |
| `pnpm eval <prompt-id> --live` | Run a prompt against the model (spends API credit) |
| `pnpm any-scan` | Fail on any `any` in package sources (no network) |

Anything that calls the model needs `ANTHROPIC_API_KEY` in the environment.

## How a prompt is defined

A prompt is an object with schemas on both sides, not a string:

```ts
export const conventionalCommitFromDiff: Prompt<Input, Output> = {
  id: 'commit/conventional-from-diff',
  version: '2.0.0',
  inputSchema,            // Zod: validated before the request is sent
  outputSchema,           // Zod: sent to the API as a structured-output format
  systemPrompt: '...',
  renderUserMessage: (input) => `Staged diff:\n\n${input.diff}`,
  modelConfig: { maxTokens: 16_000, effort: 'low' },
  evalCases: [/* input, reference output, counterexample, named assertions */],
};
```

`runPrompt(prompt, input, { client })` is the only place a request is built. It
returns one of four results, and callers have to handle each:

| Status | Meaning |
|---|---|
| `ok` | Output parsed and matches the schema |
| `refused` | The model declined; there is no output |
| `truncated` | The response hit `max_tokens`; the output is incomplete and is not parsed |
| `invalid` | The response did not parse against the schema |

The tools never treat the last three as "nothing found". The review bot posts
"not reviewed", the sentinel reports "unclassified", and the hook reports "not
audited".

The prompts: `component/react-functional`, `refactor/any-to-unknown`,
`test/rtl-for-component`, `a11y/component-audit`, `adr/from-conversation`,
`commit/conventional-from-diff`, `review/house-style`, `types/any-classification`.

## Evals

Each prompt has three or four cases. A case is an input, a reference output, a
counterexample (a plausible wrong output), and a list of small named assertions.
There are two modes, and they answer different questions.

**Offline** asks whether the graders work. For every case the reference must
pass every assertion and the counterexample must fail at least one. It runs in
CI and costs nothing. It says nothing about the model.

```bash
pnpm eval --all --offline
```

**Live** asks whether the prompt works. It calls the model for every case and
grades the answers.

```bash
pnpm eval a11y/component-audit --live --reps 3 --threshold 0.8
```

Live results are written to `eval-results/<timestamp>/`. `results.jsonl` has one
row per answer with each check's outcome. `errors.jsonl` holds runs that
produced nothing gradeable (API errors, unparseable responses, a request served
by a different model than the one asked for). Truncated and refused runs are
counted separately and never scored as failures. The exit code is 0 when every
prompt meets the threshold, 1 when one falls below it, and 2 when the run had
errors or graded nothing.

The `Live evals` workflow runs the same command on manual dispatch.

## The tools

### any-sentinel

```bash
pnpm build
node packages/any-sentinel/dist/bin/any-sentinel.js --no-classify src/    # list only, no model call
node packages/any-sentinel/dist/bin/any-sentinel.js src/                  # classify each usage
```

The scan is syntactic (ts-morph), so the word "any" in a comment or string is
not matched. Classification makes one request per file that contains an `any`.
Options: `--format markdown|json`, `--report <file>`, and
`--fail-on lazy|any|never` (default `lazy`).

Exit codes: 0 clean under the policy, 1 policy violated, 2 usage error or no
credentials, 3 some usages could not be classified.

### a11y-prompt-hook

Audits the staged `.tsx` files, or the files passed as arguments, with the
`a11y/component-audit` prompt. High and critical findings block the commit;
lower ones are printed.

To wire it into a project with Husky:

```bash
pnpm add -D husky
pnpm exec husky init
echo 'node packages/a11y-prompt-hook/dist/bin/a11y-hook.js' > .husky/pre-commit
```

This repository does not install the hook on contributors. The hook fails open:
with no credentials, or when a request fails, it warns and lets the commit
through. `SKIP_A11Y_HOOK=true` bypasses it and appends a line to
`.a11y-hook/bypass.log`.

The audit reads source code only. It cannot see rendered output, computed
contrast, or focus order, so it complements a tool like axe; it does not
replace one.

### pr-review-bot

Used by [`.github/workflows/ai-review.yml`](./.github/workflows/ai-review.yml).
On each push to a pull request it:

1. Skips forks, drafts, and pull requests labelled `skip-review`.
2. Reads `docs/house-style.md` from the **base** commit, so a pull request
   cannot change the rules it is judged by.
3. Sends the diff to the model inside a delimiter, marked as data. Pull request
   content is untrusted input.
4. Discards any finding that does not point at a line the pull request adds.
5. Neutralises mentions, HTML, images and links in the model's text, and
   updates its one comment in place.

Pull requests with more than 1000 changed lines get a "not reviewed" notice
instead of a partial review. The action is not bundled: the workflow installs
and builds the workspace before using it, so it works as a local action in this
repository and is not published for use from others.

## CI

| Workflow | Trigger | What it does |
|---|---|---|
| [`ci.yml`](./.github/workflows/ci.yml) | Pull requests, pushes to `main` | Build, lint, typecheck, tests, offline eval, `any` scan. No secrets |
| [`ai-review.yml`](./.github/workflows/ai-review.yml) | Pull requests touching `.ts` or `.tsx` | House style review comment; `any` classification in the job summary |
| [`evals.yml`](./.github/workflows/evals.yml) | Manual | Live eval; uploads the result files |

Workflows default to a read-only token, grant `pull-requests: write` only to
the review job, and pin actions to commit SHAs. Dependabot keeps the pins and
the npm dependencies current. The review and eval workflows need an
`ANTHROPIC_API_KEY` repository secret.

## Working on this repository with a coding agent

- [`AGENTS.md`](./AGENTS.md) holds the commands, conventions and the
  verification gate, in the cross-tool format. `CLAUDE.md` imports it.
- [`.claude/settings.json`](./.claude/settings.json) pre-approves the offline
  scripts, asks before a live eval, and denies reading `.env` files.
- A `PostToolUse` hook runs the offline `any` scan on every TypeScript file the
  agent edits and hands any finding straight back to it.
- Two skills, `add-prompt` and `run-evals`, cover the two tasks with steps an
  agent would otherwise get wrong.

## What is verified, and what is not

Verified in this repository, on every CI run:

- Everything compiles, lints and typechecks under strict settings.
- Unit tests cover the request `runPrompt` builds, its handling of refusals,
  truncation and invalid output, the `any` scan, diff parsing, finding
  filtering, comment sanitising, and each tool's failure paths. Tests use a fake
  client and make no network calls.
- Every eval case's graders accept its reference and reject its counterexample.

Not verified:

- **How well the prompts perform.** No live eval result is committed. The
  reference outputs and counterexamples were drafted with a model and have not
  been through independent human review. Run the live eval before relying on
  any prompt.
- **The `effort` setting per prompt.** These are starting points, not tuned
  values.
- **The review bot against real pull requests.** Its logic is tested against a
  fake GitHub client.

## Costs and limits

- The default model is set in one place,
  [`packages/prompt-library/src/model.ts`](./packages/prompt-library/src/model.ts).
  The hook makes one request per staged `.tsx` file and the sentinel one per
  file containing an `any`. If that is too expensive for your volume, set
  `modelConfig.model` on those prompts to a smaller model and rerun the live eval.
- Structured output guarantees the shape of an answer, not that it is right.
  A finding can still be wrong. The review comment says it does not replace
  human review, and that is meant literally.
- Live results vary between runs. The eval prints the noise floor for its sample
  size; raise `--reps` before reading anything into a small difference.

## Decisions

The reasons behind the main choices are in [`DECISIONS.md`](./DECISIONS.md).
