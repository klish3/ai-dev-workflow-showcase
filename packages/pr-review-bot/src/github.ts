import type { getOctokit } from '@actions/github';
import type { ReviewGitHub } from './review.js';

type Octokit = ReturnType<typeof getOctokit>;

/** The identity the default `GITHUB_TOKEN` posts as. */
const BOT_LOGIN = 'github-actions[bot]';

export type PullRequestRef = {
  readonly owner: string;
  readonly repo: string;
  readonly number: number;
  readonly baseSha: string;
};

function isNotFound(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'status' in error && error.status === 404;
}

/** Binds the review's GitHub operations to one pull request. */
export function githubFor(octokit: Octokit, pr: PullRequestRef): ReviewGitHub {
  const { owner, repo, number, baseSha } = pr;
  return {
    async getDiff() {
      const response = await octokit.rest.pulls.get({
        owner,
        repo,
        pull_number: number,
        mediaType: { format: 'diff' },
      });
      // With the diff media type the body is the raw diff text, not the typed JSON.
      return response.data as unknown as string;
    },

    async getFileAtBase(path) {
      try {
        const response = await octokit.rest.repos.getContent({ owner, repo, path, ref: baseSha });
        const data = response.data;
        if (Array.isArray(data) || data.type !== 'file') return null;
        return Buffer.from(data.content, 'base64').toString('utf8');
      } catch (error) {
        if (isNotFound(error)) return null;
        throw error;
      }
    },

    async listOwnComments() {
      const comments = await octokit.paginate(octokit.rest.issues.listComments, {
        owner,
        repo,
        issue_number: number,
        per_page: 100,
      });
      // Anyone can paste the hidden marker into a comment; only the bot's own are candidates for update.
      return comments
        .filter((comment) => comment.user?.login === BOT_LOGIN)
        .map((comment) => ({ id: comment.id, body: comment.body ?? '' }));
    },

    async createComment(body) {
      await octokit.rest.issues.createComment({ owner, repo, issue_number: number, body });
    },

    async updateComment(id, body) {
      await octokit.rest.issues.updateComment({ owner, repo, comment_id: id, body });
    },
  };
}
