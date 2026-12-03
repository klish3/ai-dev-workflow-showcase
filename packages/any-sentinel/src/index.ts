import { readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { anyClassification, runPrompt, type PromptClient } from '@tawanda/prompt-library';
import { Project, SyntaxKind } from 'ts-morph';

export type AnyUsage = {
  /** Path relative to the working directory. */
  readonly file: string;
  readonly line: number;
  /** The declaration or expression containing the `any`. */
  readonly snippet: string;
};

/**
 * `unclassified` means the model gave no usable answer for this usage. It is
 * kept apart from `lazy` so an API outage cannot look like bad code.
 */
export type Classification = 'legitimate_escape' | 'lazy' | 'unclassified';

export type AnyReport = AnyUsage & {
  readonly classification: Classification;
  readonly reason: string;
  readonly suggestedReplacement: string | null;
};

const SOURCE_GLOBS = ['**/*.ts', '**/*.tsx'];
const IGNORED = ['!**/node_modules/**', '!**/dist/**', '!**/*.d.ts'];

/**
 * Finds every `any` type keyword under the given files or directories.
 * Purely syntactic: no type-checking, no network, and comments or strings
 * that contain the word are not matched.
 */
export function scanForAny(paths: readonly string[], cwd: string = process.cwd()): AnyUsage[] {
  const project = new Project({ skipAddingFilesFromTsConfig: true, skipFileDependencyResolution: true });

  for (const path of paths) {
    const absolute = resolve(cwd, path);
    if (statSync(absolute).isDirectory()) {
      project.addSourceFilesAtPaths([...SOURCE_GLOBS.map((glob) => join(absolute, glob)), ...IGNORED]);
    } else {
      project.addSourceFileAtPath(absolute);
    }
  }

  const usages: AnyUsage[] = [];
  for (const sourceFile of project.getSourceFiles()) {
    for (const node of sourceFile.getDescendantsOfKind(SyntaxKind.AnyKeyword)) {
      usages.push({
        file: relative(cwd, sourceFile.getFilePath()),
        line: node.getStartLineNumber(),
        snippet: (node.getParent() ?? node).getText(),
      });
    }
  }
  return usages.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line);
}

export type ClassifyOptions = {
  readonly client: PromptClient;
  readonly cwd?: string;
  readonly readFile?: (path: string) => string;
  readonly warn?: (message: string) => void;
};

/**
 * Classifies usages with one model call per file, so the model sees each
 * `any` in context and a file with ten of them costs one request, not ten.
 */
export async function classifyUsages(usages: readonly AnyUsage[], options: ClassifyOptions): Promise<AnyReport[]> {
  const cwd = options.cwd ?? process.cwd();
  const readFile = options.readFile ?? ((path: string) => readFileSync(path, 'utf8'));
  const warn = options.warn ?? ((message: string) => { console.warn(message); });

  const byFile = new Map<string, AnyUsage[]>();
  for (const usage of usages) byFile.set(usage.file, [...(byFile.get(usage.file) ?? []), usage]);

  const reports: AnyReport[] = [];
  for (const [file, fileUsages] of byFile) {
    const unclassified = (reason: string): AnyReport[] =>
      fileUsages.map((usage) => ({ ...usage, classification: 'unclassified', reason, suggestedReplacement: null }));

    let result;
    try {
      result = await runPrompt(
        anyClassification,
        {
          filePath: file,
          sourceCode: readFile(resolve(cwd, file)),
          usages: fileUsages.map((usage, index) => ({ id: `u${index + 1}`, line: usage.line, snippet: usage.snippet })),
        },
        { client: options.client },
      );
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      warn(`any-sentinel: could not classify ${file}: ${detail}`);
      reports.push(...unclassified(`request failed: ${detail}`));
      continue;
    }

    if (result.status !== 'ok') {
      warn(`any-sentinel: no usable answer for ${file} (${result.status})`);
      reports.push(...unclassified(`model response was ${result.status}`));
      continue;
    }

    const answers = new Map(result.output.classifications.map((entry) => [entry.id, entry]));
    fileUsages.forEach((usage, index) => {
      const answer = answers.get(`u${index + 1}`);
      reports.push(
        answer === undefined
          ? { ...usage, classification: 'unclassified', reason: 'model did not answer this usage', suggestedReplacement: null }
          : {
              ...usage,
              classification: answer.classification,
              reason: answer.reason,
              suggestedReplacement: answer.suggestedReplacement,
            },
      );
    });
  }
  return reports;
}

/** Longest run of backticks in the text, so a fence can be made that the text cannot close. */
function fenceFor(text: string): string {
  const longest = Math.max(0, ...(text.match(/`+/g) ?? []).map((run) => run.length));
  return '`'.repeat(Math.max(3, longest + 1));
}

export function renderMarkdown(usages: readonly AnyUsage[], reports: readonly AnyReport[] | null): string {
  const lines = ['# any-sentinel report', ''];
  if (usages.length === 0) {
    lines.push('No `any` found.');
    return `${lines.join('\n')}\n`;
  }

  if (reports === null) {
    lines.push(`Found ${usages.length} use(s) of \`any\`. Not classified (offline scan).`, '');
    for (const usage of usages) lines.push(`- \`${usage.file}:${usage.line}\``);
    return `${lines.join('\n')}\n`;
  }

  const count = (classification: Classification): number =>
    reports.filter((report) => report.classification === classification).length;
  lines.push(
    `Found ${reports.length} use(s) of \`any\`: ${count('lazy')} lazy, ${count('legitimate_escape')} legitimate, ${count('unclassified')} unclassified.`,
    '',
  );
  for (const report of reports) {
    const fence = fenceFor(report.snippet);
    lines.push(
      `## ${report.file}:${report.line}`,
      '',
      `- **Classification:** ${report.classification}`,
      `- **Reason:** ${report.reason}`,
      ...(report.suggestedReplacement === null ? [] : [`- **Suggestion:** \`${report.suggestedReplacement}\``]),
      '',
      `${fence}ts`,
      report.snippet,
      fence,
      '',
    );
  }
  return lines.join('\n');
}
