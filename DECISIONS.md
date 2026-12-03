# Decisions

Newest first. Each entry says what was decided and why, so it can be revisited
when the reason stops holding.

## 2026-12-03

### One model-call path

Every tool calls the model through `runPrompt` in the prompt library. Before
this, each tool built its own request, so the eval tested code that nothing
shipped. With one path, the request the live eval sends is the request the
tools send.

### Structured outputs instead of "reply in JSON"

The output schema is sent to the API as a structured-output format
(`output_config.format`), and the response is validated against the same Zod
schema. The earlier approach asked for JSON in the prompt and called
`JSON.parse`. Prompts no longer mention JSON at all.

`runPrompt` uses `messages.create` and parses the text itself, not the SDK's
`messages.parse()` helper. The helper throws when a response is truncated or
refused, and those need to be distinct, typed outcomes here.

### Default model, and no sampling parameters

The default is `claude-opus-5-5`, set once in `model.ts`. The request does not
send `temperature`, `top_p` or `top_k`: the current model family rejects them.
Depth is set per prompt with `effort`. The efforts chosen (low for
classification and commit messages, medium for audits and refactors, high for
code generation) are untested starting points and should be tuned against the
live eval.

`max_tokens` is 16,000 for every prompt. Thinking counts toward it, and a
truncated response is reported as `truncated`, never parsed.

### Refusal fallback is on, and the eval refuses to score it

Requests opt into server-side fallback, so a tool still gets an answer if the
requested model declines. The response records which model served it. The live
eval treats a response from a different model as an error row, not a score,
because a number produced by another model says nothing about the configuration
under test.

### Offline evals test the graders, not the model

Each case carries a reference output and a counterexample. The offline eval
checks that the reference passes every assertion and the counterexample fails
at least one. This is the only eval that runs in CI. It is free and
deterministic, and it catches the most common eval bug, an assertion that
cannot fail.

It makes no claim about model quality. That needs the live eval, which runs on
manual dispatch because it costs money and varies between runs.

The reference outputs and counterexamples were drafted with a model. They are
plausible, and they have not been independently reviewed by a person.

### Errors are not failures

In the live eval, API errors, unparseable responses and model mismatches go to
`errors.jsonl`. Truncated and refused runs are counted but not scored. A run
with errors exits 2 so that an outage cannot be read as a regression, and a run
that graded nothing has no pass rate, not a pass rate of zero.

The tools follow the same rule: `unclassified`, `not audited` and `not reviewed`
are separate outcomes from a clean result.

### The review bot treats the pull request as untrusted

The diff is text written by whoever opened the pull request. It is wrapped in a
delimiter and described to the model as data. Three things limit what an
injected instruction can achieve even if the model follows it: the output is
constrained to a findings schema, findings that do not point at an added line
are dropped, and mentions, HTML, images and Markdown links are neutralised
before posting. The
style guide is read from the base commit so a pull request cannot rewrite it.

### Forks are skipped

Pull requests from forks receive no secrets and a read-only token, so the
review job cannot run for them. The workflow skips them explicitly. Running the
bot on `pull_request_target` would give fork code a path to the API key, and
that trade is not worth it for a style check.

For pull requests from branches in this repository, the job runs the bot as it
exists on the pull request branch. Anyone who can push a branch can already edit
the workflow, so checking out the base branch for the bot would not add a
boundary.

### One comment, updated in place

The bot posts a single summary comment and edits it on each push. The earlier
description said "line-by-line"; the code never did that. Inline comments need
positions that survive force-pushes and a way to resolve stale threads, which
is more machinery than this example should carry.

### No prompt caching

The system prompts are a few hundred tokens, below the minimum cacheable
length, so a cache breakpoint would do nothing. Revisit if a prompt gains a
large fixed prefix, such as a long style guide.

### Toolchain versions

- **TypeScript 6.0, not 7.** `typescript-eslint` 8 supports TypeScript below
  6.1, and type-aware linting matters more here than the newer compiler.
- **Anthropic SDK 1.16.** The release one patch newer was hours old on the day
  of the upgrade and was held back by pnpm's release-age gate. The gate was left
  in place.
- **Zod 4.**
- **Node 22.13 minimum, Node 26 in CI, `node24` for the action runtime.**
- **ESM throughout**, with `NodeNext` resolution.

### `any` is banned outright in this repository

ESLint and the offline scan both fail on any `any` in package sources. The
classifier that separates legitimate escapes from lazy ones is for codebases
that cannot ban it yet; here it only explains a finding CI has already rejected.

### No docs site

Entry 1 below chose a documentation framework for a site that was never built.
The README is the documentation. The entry is withdrawn.

### No git hooks installed on contributors

The accessibility hook is a tool this repository ships, with wiring
instructions. It is not installed here, because the repository contains no
`.tsx` application code and a hook that calls a paid API should be opted into.

## Earlier decisions

1. **Docs framework: Astro Starlight.** *Withdrawn 2026-12-03; see "No docs
   site" above.*

2. **Zod for inputs and outputs.** Still current. Schemas define both sides of
   every prompt. Since 2026-12-03 the output schema also constrains generation,
   where before it only validated afterwards.

3. **ts-morph for any-sentinel.** Still current. It gives a readable API over
   the TypeScript compiler for walking the syntax tree. The scan uses syntax
   only and does not load a `tsconfig.json`.

4. **The accessibility hook blocks on high and critical only.** Still current.
   Lower severities are printed, so a team can adopt the hook without it
   stopping every commit.
