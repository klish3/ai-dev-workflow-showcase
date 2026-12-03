import * as core from '@actions/core';
import * as github from '@actions/github';
import { createClient } from '@tawanda/prompt-library';
import { z } from 'zod';
import { githubFor } from './github.js';
import { reviewPullRequest } from './review.js';

/** The fields of the `pull_request` webhook payload this action reads. */
const pullRequestSchema = z.object({
  number: z.number(),
  draft: z.boolean().default(false),
  labels: z.array(z.object({ name: z.string() })).default([]),
  base: z.object({ sha: z.string(), repo: z.object({ full_name: z.string() }) }),
  // The head repository is null when a fork has been deleted.
  head: z.object({ repo: z.object({ full_name: z.string() }).nullable() }),
});

async function main(): Promise<void> {
  if (github.context.eventName !== 'pull_request') {
    core.info(`Event is ${github.context.eventName}, not pull_request. Nothing to review.`);
    return;
  }
  const pullRequest = pullRequestSchema.parse(github.context.payload.pull_request);

  // Fork pull requests do not receive secrets, so an empty key is expected there.
  const apiKey = core.getInput('anthropic-api-key');
  if (apiKey === '') {
    core.warning('No Anthropic API key available to this run. Skipping review.');
    return;
  }
  const token = core.getInput('github-token', { required: true });

  const outcome = await reviewPullRequest(
    {
      labels: pullRequest.labels.map((label) => label.name),
      isDraft: pullRequest.draft,
      isFork: pullRequest.head.repo?.full_name !== pullRequest.base.repo.full_name,
    },
    {
      github: githubFor(github.getOctokit(token), {
        ...github.context.repo,
        number: pullRequest.number,
        baseSha: pullRequest.base.sha,
      }),
      client: createClient({ apiKey }),
      log: (message) => {
        core.info(message);
      },
    },
  );
  core.setOutput('status', outcome.status);
  if (outcome.status === 'reviewed') core.setOutput('findings', String(outcome.findings.length));
}

main().catch((error: unknown) => {
  core.setFailed(error instanceof Error ? error.message : String(error));
});
