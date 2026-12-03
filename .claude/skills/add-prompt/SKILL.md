---
name: add-prompt
description: Add a new prompt to the prompt library, or change an existing one, with its eval cases, reference outputs and registry entry. Use when asked to create, edit or version a prompt in packages/prompt-library.
---

# Add or change a prompt

A prompt in this repository is a typed object, not a string. Read
`packages/prompt-library/src/types.ts` for the `Prompt` and `EvalCase` shapes and
`packages/prompt-library/src/prompts/conventional-commit-from-diff.ts` for a
small complete example before writing anything.

## Steps

1. **Create `packages/prompt-library/src/prompts/<name>.ts`** exporting one
   `Prompt<Input, Output>`:
   - `id` is `<area>/<name>`, `version` starts at `1.0.0`.
   - `inputSchema` and `outputSchema` are Zod objects. The output schema is sent
     to the API as a structured-output format, so the model's answer is
     constrained to it. Describe fields with `.describe()`. Do not add a
     free-text "reasoning" field.
   - `systemPrompt` says who reads the output, what it is used for and what good
     looks like. Write plain sentences. Do not ask for JSON, and do not use
     capital-letter emphasis.
   - `renderUserMessage` builds the user turn. If any input is text the caller
     does not control (a diff, a file from a pull request), wrap it in a named
     tag and say in the system prompt that it is data, as
     `house-style-review.ts` does.
   - `modelConfig` sets `maxTokens` and `effort`. Leave `model` unset to use the
     library default.

2. **Write three to five eval cases.** Each case has:
   - `reference`: an output a careful person would accept.
   - `counterexample`: a plausible wrong output, the mistake you most expect.
   - `assertions`: small named checks, each testing one property.

   Include at least one negative case, where the right answer is to find
   nothing or change nothing.

3. **Register it** in `packages/prompt-library/src/registry.ts` and export it
   from `packages/prompt-library/src/index.ts`.

4. **Check the graders:** `pnpm eval <id> --offline`. It fails if a reference
   does not pass every assertion, or a counterexample passes all of them.

5. **Run `pnpm check`.**

6. **Tell the user the prompt has not been run against a model.** The offline
   eval proves the graders work, nothing more. Offer the live eval
   (`pnpm eval <id> --live --reps 3`); it spends API credit, so ask first.

## Changing an existing prompt

Bump `version` (major when the input or output schema changes, minor when the
instructions change), update any case the change affects, and repeat steps 4 to 6.
