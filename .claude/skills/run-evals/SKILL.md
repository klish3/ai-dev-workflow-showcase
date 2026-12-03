---
name: run-evals
description: Run the prompt library's evals and interpret the results. Use when asked to evaluate a prompt, check whether a prompt change helped, or explain an eval failure.
---

# Run the evals

There are two modes, and they answer different questions.

## Offline: do the graders work?

```bash
pnpm eval --all --offline
```

No network and no cost. For every case it checks that the committed reference
output passes every assertion and that the counterexample fails at least one.
A failure here means an eval case is wrong, not that the model is.

## Live: does the prompt work?

```bash
pnpm eval <prompt-id> --live --reps 3
```

This calls the model once per case per repetition and spends the user's API
credit. **Ask before running it**, and say how many calls it will make (cases ×
reps; the command prints the number first). It needs `ANTHROPIC_API_KEY`.

Results go to `eval-results/<timestamp>/`:

- `results.jsonl`: one row per run that produced an answer, with each named
  check and whether it passed. Truncated and refused runs are listed here with
  that status and are not scored.
- `errors.jsonl`: runs that produced no gradeable answer because of the API, an
  unparseable response, or a different model serving the request.

Exit code 0 means every prompt met the threshold, 1 means at least one was below
it, and 2 means the run had errors or graded nothing, so it is not a result.

## Reading the result

- Read failing rows before the pass rate. The check name says which property
  failed; the row has the output.
- The command prints the noise floor for the sample size. Do not report a
  difference smaller than that as an improvement or a regression. Raise `--reps`
  instead.
- To compare a prompt change, run the same command before and after the change
  and compare the two result directories. Report both numbers, the number of
  graded runs, and the error counts.
- Never count an error, truncation or refusal as a pass or a fail. Report them
  separately.
