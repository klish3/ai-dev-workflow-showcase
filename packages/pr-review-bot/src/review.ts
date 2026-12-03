import { houseStyleReview, runPrompt, type PromptClient } from '@tawanda/prompt-library';
import { parseDiff, type AddedLines } from './diff.js';

export const STYLE_GUIDE_PATH = 'docs/house-style.md';
export const SKIP_LABEL = 'skip-review';
export const MAX_CHANGED_LINES = 1000;

/** Hidden marker that identifies the bot's own comment so it can be updated in place. */
export const COMMENT_MARKER = '<!-- pr-review-bot:summary -->';

export type Finding = {
  readonly file: string;
  readonly line: number;
  readonly severity: 'low' | 'medium' | 'high' | 'critical';
  readonly rule: string;
  readonly comment: string;
  readonly suggestion: string | null;
};

/** The GitHub operations the review needs, so tests can supply a fake. */
export type ReviewGitHub = {
  getDiff: () => Promise<string>;
  /** Content of a file at the pull request's base commit, or null if it does not exist there. */
  getFileAtBase: (path: string) => Promise<string | null>;
  /** Comments on the pull request written by this bot's own identity. */
  listOwnComments: () => Promise<ReadonlyArray<{ readonly id: number; readonly body: string }>>;
  createComment: (body: string) => Promise<void>;
  updateComment: (id: number, body: string) => Promise<void>;
};

export type ReviewContext = {
  readonly labels: readonly string[];
  readonly isDraft: boolean;
  /** True when the head branch lives in a different repository from the base. */
  readonly isFork: boolean;
};

export type ReviewDeps = {
  readonly github: ReviewGitHub;
  readonly client: PromptClient;
  readonly log: (message: string) => void;
};

export type ReviewOutcome =
  | { readonly status: 'skipped'; readonly reason: string }
  | { readonly status: 'not_reviewed'; readonly reason: string }
  | { readonly status: 'reviewed'; readonly findings: readonly Finding[]; readonly dropped: number };

/** Keeps findings that point at a line the pull request actually added. */
export function keepFindingsOnAddedLines(
  findings: readonly Finding[],
  addedLines: AddedLines,
): { kept: Finding[]; dropped: number } {
  const kept = findings.filter((finding) => addedLines.get(finding.file)?.has(finding.line) === true);
  return { kept, dropped: findings.length - kept.length };
}

/**
 * Makes model-written text safe to post. The model has read attacker-controlled
 * diff content, so its output is treated as untrusted too: it must not be able
 * to notify people, embed remote images, disguise a link behind other text,
 * or forge the bot's hidden marker.
 */
export function sanitise(text: string): string {
  return text
    .replaceAll(/\s+/g, ' ')
    .replaceAll('<', '&lt;')
    .replaceAll('![', '[')
    .replaceAll('](', '] (')
    .replaceAll(/@(?=[\w-])/g, '@​')
    .trim();
}

function inlineCode(text: string): string {
  const flat = text.replaceAll(/\s+/g, ' ').trim();
  const longest = Math.max(0, ...(flat.match(/`+/g) ?? []).map((run) => run.length));
  const fence = '`'.repeat(longest + 1);
  return `${fence} ${flat} ${fence}`;
}

export function renderReview(findings: readonly Finding[], dropped: number): string {
  const lines = [COMMENT_MARKER, '## House style review', ''];
  if (findings.length === 0) {
    lines.push(`No violations of \`${STYLE_GUIDE_PATH}\` found in the added lines.`);
  } else {
    lines.push(`${findings.length} finding(s) against \`${STYLE_GUIDE_PATH}\`:`, '');
    for (const finding of findings) {
      lines.push(
        `- **${sanitise(finding.file)}:${finding.line}** [${finding.severity}] ${sanitise(finding.rule)}: ${sanitise(finding.comment)}`,
      );
      if (finding.suggestion !== null && finding.suggestion.trim() !== '') {
        lines.push(`  - Suggestion: ${inlineCode(finding.suggestion)}`);
      }
    }
  }
  if (dropped > 0) {
    lines.push('', `${dropped} finding(s) were discarded because they did not point at a line this pull request adds.`);
  }
  lines.push('', '_Automated review of style rules only. It does not replace human review._');
  return lines.join('\n');
}

export function renderNotice(message: string): string {
  return [COMMENT_MARKER, '## House style review', '', message].join('\n');
}

/** Posts the summary, replacing the bot's previous one so pushes do not pile up comments. */
async function upsertComment(github: ReviewGitHub, body: string): Promise<void> {
  const existing = (await github.listOwnComments()).find((comment) => comment.body.includes(COMMENT_MARKER));
  if (existing) await github.updateComment(existing.id, body);
  else await github.createComment(body);
}

export async function reviewPullRequest(context: ReviewContext, deps: ReviewDeps): Promise<ReviewOutcome> {
  const { github, client, log } = deps;
  const skip = (reason: string): ReviewOutcome => {
    log(`Skipping review: ${reason}.`);
    return { status: 'skipped', reason };
  };

  if (context.isFork) return skip('pull request comes from a fork');
  if (context.isDraft) return skip('pull request is a draft');
  if (context.labels.includes(SKIP_LABEL)) return skip(`pull request has the ${SKIP_LABEL} label`);

  // The rules come from the base commit, so a pull request cannot rewrite
  // the style guide it is being judged against.
  const styleGuide = await github.getFileAtBase(STYLE_GUIDE_PATH);
  if (styleGuide === null || styleGuide.trim() === '') {
    return skip(`${STYLE_GUIDE_PATH} does not exist on the base branch`);
  }

  const diff = await github.getDiff();
  const { addedLines, changedLineCount } = parseDiff(diff);
  if (addedLines.size === 0) return skip('pull request adds no lines');

  if (changedLineCount > MAX_CHANGED_LINES) {
    const reason = `${changedLineCount} changed lines is over the ${MAX_CHANGED_LINES}-line limit for automated review`;
    await upsertComment(github, renderNotice(`Not reviewed: ${reason}.`));
    return { status: 'not_reviewed', reason };
  }

  const result = await runPrompt(houseStyleReview, { styleGuide, diff }, { client });
  if (result.status !== 'ok') {
    // No answer is not the same as "no violations": say so instead of posting a clean bill.
    const reason = `the model response was ${result.status}`;
    await upsertComment(github, renderNotice(`Not reviewed: ${reason}.`));
    return { status: 'not_reviewed', reason };
  }

  const { kept, dropped } = keepFindingsOnAddedLines(result.output.findings, addedLines);
  await upsertComment(github, renderReview(kept, dropped));
  log(`Posted ${kept.length} finding(s); discarded ${dropped}.`);
  return { status: 'reviewed', findings: kept, dropped };
}
