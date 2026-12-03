# AGENTS.md

Instructions for coding agents working in this repository. People should start
with `README.md`.

## What this is

A pnpm workspace of four TypeScript packages that treat prompts as versioned,
typed, tested code:

| Package | What it does |
|---|---|
| `packages/prompt-library` | The prompts, the single model-call function `runPrompt`, and the eval runner |
| `packages/any-sentinel` | CLI: finds every `any` and classifies each as a legitimate escape or a lazy one |
| `packages/a11y-prompt-hook` | Pre-commit CLI: accessibility audit of staged `.tsx` files |
| `packages/pr-review-bot` | GitHub Action: reviews a pull request's added lines against `docs/house-style.md` |

The three tools depend on the prompt library and call the model only through it.

## Commands

Use pnpm (the version is pinned in `package.json`; `corepack enable` provides it).
Run everything from the repository root.

| Command | Purpose |
|---|---|
| `pnpm install --frozen-lockfile` | Install |
| `pnpm build` | Compile every package to `dist/` |
| `pnpm lint` | ESLint, type-aware, `any` is an error |
| `pnpm typecheck` | `tsc --noEmit` over sources and tests |
| `pnpm test` | Vitest, all packages |
| `pnpm test packages/<name>` | Tests for one package |
| `pnpm eval --all --offline` | Check eval graders against committed outputs; no network |
| `pnpm any-scan` | Offline scan; fails on any `any` in package sources |
| `pnpm check` | All of the above, in order. Run before saying work is done |

`pnpm eval ... --live` calls the Anthropic API and spends money. Do not run it
unless the user asks for it or agrees to it. No other command needs a network
or a key.

## Conventions

- `docs/house-style.md` is the rule set (HS-1 to HS-9). The review bot enforces
  the same file, so follow it and cite rule IDs when discussing style.
- Every model call goes through `runPrompt` in
  `packages/prompt-library/src/run.ts`. Do not build an API request elsewhere.
- `runPrompt` returns `ok`, `refused`, `truncated` or `invalid`. Handle all
  four. A result that is not `ok` is never an empty or clean answer.
- Request parameters live in `run.ts` and `model.ts`. The default model does
  not accept `temperature`, `top_p`, `top_k` or a thinking budget; do not add
  them. Depth is controlled with `effort` in each prompt's `modelConfig`.
- Packages are ES modules with `NodeNext` resolution: relative imports end in
  `.js`, and type-only imports use `import type`.
- Tests never call the network. Use the fake client in
  `packages/prompt-library/test/helpers.ts`.
- Text a model wrote, and text from a pull request, is untrusted input. See
  `packages/pr-review-bot/src/review.ts` for how it is delimited, filtered and
  sanitised before posting.

## Changing a prompt

A prompt change is a code change with a test. Bump the prompt's `version`,
update its eval cases (each needs a `reference` and a `counterexample`), and run
`pnpm eval <id> --offline`. The offline eval proves the graders work; only a
live run says anything about the model, so report a prompt change as "not run
against a model" unless a live eval was run.

## Before finishing

Run `pnpm check`. If it fails, fix the cause; do not skip tests, loosen lint
rules, or weaken an eval assertion to get it passing. Say plainly what was not
verified, in particular anything that needs a live model call or a GitHub run.

## Do not

- Commit `.env` files, API keys, or `eval-results/`.
- Add dependencies without need. pnpm's release-age gate refuses versions
  published very recently; do not add exclusions to get around it.
- Edit `pnpm-lock.yaml` by hand.
