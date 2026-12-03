import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { componentAudit, runPrompt, type PromptClient } from '@tawanda/prompt-library';

export type Finding = {
  readonly severity: 'low' | 'medium' | 'high' | 'critical';
  readonly issue: string;
  readonly remediation: string;
};

/**
 * `skipped` means the audit could not produce an answer for this file
 * (request failed, refused, truncated). The hook fails open on those: a
 * pre-commit check that blocks whenever the API is unreachable gets disabled.
 */
export type FileAudit =
  | { readonly file: string; readonly status: 'audited'; readonly findings: readonly Finding[] }
  | { readonly file: string; readonly status: 'skipped'; readonly reason: string };

export type AuditOutcome = {
  readonly files: readonly FileAudit[];
  /** True when at least one audited file has a high or critical finding. */
  readonly blocked: boolean;
};

const BLOCKING: ReadonlySet<Finding['severity']> = new Set(['high', 'critical']);

/** Staged .tsx files that were added, copied or modified. */
export function stagedTsxFiles(cwd: string = process.cwd()): string[] {
  const output = execFileSync('git', ['diff', '--cached', '--name-only', '--diff-filter=ACM', '-z'], {
    cwd,
    encoding: 'utf8',
  });
  // -z separates names with NUL, so paths containing spaces or newlines survive.
  return output.split('\0').filter((name) => name.endsWith('.tsx'));
}

export type AuditOptions = {
  readonly client: PromptClient;
  readonly readFile?: (path: string) => string;
};

export async function auditFiles(files: readonly string[], options: AuditOptions): Promise<AuditOutcome> {
  const readFile = options.readFile ?? ((path: string) => readFileSync(path, 'utf8'));
  const audits: FileAudit[] = [];

  for (const file of files) {
    try {
      const result = await runPrompt(componentAudit, { sourceCode: readFile(file) }, { client: options.client });
      audits.push(
        result.status === 'ok'
          ? { file, status: 'audited', findings: result.output.findings }
          : { file, status: 'skipped', reason: `model response was ${result.status}` },
      );
    } catch (error) {
      audits.push({ file, status: 'skipped', reason: error instanceof Error ? error.message : String(error) });
    }
  }

  return {
    files: audits,
    blocked: audits.some(
      (audit) => audit.status === 'audited' && audit.findings.some((finding) => BLOCKING.has(finding.severity)),
    ),
  };
}

export function renderOutcome(outcome: AuditOutcome): string {
  const lines: string[] = [];
  for (const audit of outcome.files) {
    if (audit.status === 'skipped') {
      lines.push(`? ${audit.file}: not audited (${audit.reason})`);
    } else if (audit.findings.length === 0) {
      lines.push(`✓ ${audit.file}`);
    } else {
      lines.push(`✗ ${audit.file}`);
      for (const finding of audit.findings) {
        lines.push(`  [${finding.severity.toUpperCase()}] ${finding.issue}`, `    ↳ ${finding.remediation}`);
      }
    }
  }
  if (outcome.blocked) {
    lines.push('', 'Commit blocked: fix the HIGH and CRITICAL findings, or set SKIP_A11Y_HOOK=true to bypass (logged).');
  }
  return lines.join('\n');
}
