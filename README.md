# AI-Augmented Development Workflow Showcase

LLMs in engineering workflows are underused because teams treat them as autocomplete instead of infrastructure. A developer throwing unstructured text into ChatGPT provides zero traceability, no reproducible standards, and cannot be automated at scale. This repository shows what the alternative looks like.

We present a completely structured, testable, composable approach broken into four composable modules. Each has a clear contract, is independently testable, and is usable in production via structured `Zod` output enforcing. 

A team adopting these patterns ships more TypeScript-correct, highly accessible, efficiently-reviewed code — leveraging AI as a force multiplier deeply integrated into hooks and CI, rather than a volatile autocomplete crutch.

## Modules

| Module | Summary | Try it |
| --- | --- | --- |
| [\`@tawanda/prompt-library\`](./packages/prompt-library) | Zod-schema bound, versioned LLM prompts with test stub CLI. | \`pnpm --filter @tawanda/prompt-library run eval <id>\` |
| [\`@tawanda/any-sentinel\`](./packages/any-sentinel) | CI CLI analyzing \`any\` statements in TS codebase to classify bad escapes. | \`pnpm exec any-sentinel ./packages\` |
| [\`@tawanda/a11y-prompt-hook\`](./packages/a11y-prompt-hook) | Husky-compatible pre-commit hook preventing inaccessible TSX code check-ins. | \`pnpm exec a11y-hook\` (staged files) |
| [\`@tawanda/pr-review-bot\`](./packages/pr-review-bot) | GH Action bot enforcing \`docs/house-style.md\` on PR diffs line-by-line. | Runs automatically in CI |

### Why Each Module Exists

- **Prompt Library:** Prompts must be treated as versioned, unit-testable components. This module removes "vibes-based" AI.
- **Any-Sentinel:** Grepping for `any` creates noise. Checking its contextual legitimate necessity prevents blanket bans allowing pragmatic typing, whilst surfacing lazy regressions immediately.
- **A11y Prompt Hook:** Manual ARIA oversight fails. Blocking terrible WCAG violations natively in git keeps the trunk accessible continuously rather than relying on reactive audits.
- **PR Review Bot:** Code review bottlenecks degrade PR throughput. Applying deterministic `house-style.md` requirements saves senior dev cycles for architecture, delegating semantics to the bot.

## Prompt Engineering as a Discipline

Treating prompts as magic strings passed into simple HTTP endpoints is software engineering malpractice. Prompt Engineering is a structural discipline that mirrors standard application engineering. Prompts must be structured as:

- **Versioned artefacts:** By codifying instructions into source control (`version:` and semantic keys), changes are diff-able and peer-reviewable.
- **Schema-bounded:** Prompts must require precise data I/O patterns. Zod validates the inputs and outputs structurally. If the LLM drifts or returns conversational text, the software must fail loudly and catch the malformed shape. 
- **Evaluated:** Changing "Please do this" to "You must do this" can drift model behaviour. Assertions evaluate the result against test stub cases offline, tracking regressions. 
- **Composable:** A prompt should perform one cohesive action rather than attempting to serve as a monolithic master task planner. Prompts call prompts. 

## Usage Journeys

**To try the prompt library:**
```bash
git clone ...
cd ai-dev-workflow-showcase
pnpm install
pnpm --filter @tawanda/prompt-library run eval component/react-functional
```

**To add any-sentinel:**
Configure `.any-sentinel.json` and run:
```bash
pnpm exec any-sentinel ./src --format markdown
```

**To review a PR:**
See the implementation in `.github/workflows/ai-review.yml`. It leverages the `@tawanda/pr-review-bot` automatically. See [PR #1](example-link) as a live "see it in action" showcase.

## Limitations

- **API Costs:** Analyzing complex diffs or massive codebases token-by-token burns credits. Rate limiting and batch processing chunks are required.
- **False-Positive Rates:** Evaluated models natively hallucinate. Zod parsing ensures the *shape* is strict, but the specific `comment` or `classification` might be misconstrued contextually. 
- **Non-determinism:** CI runs evaluated against live endpoint keys will behave differently on the same commit due to LLM stochasticity. Always use offline `--stub` evaluation in rigid checks.

--- 

Documentation Website: [Deployed via GH Pages 🔗](#)
