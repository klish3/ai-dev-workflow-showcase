/** For each file in a unified diff, the new-file line numbers of its added lines. */
export type AddedLines = ReadonlyMap<string, ReadonlySet<number>>;

export type ParsedDiff = {
  readonly addedLines: AddedLines;
  /** Added plus removed lines: the size a reviewer would see. */
  readonly changedLineCount: number;
};

const HUNK_HEADER = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/;

/**
 * Parses the unified diff GitHub returns for a pull request. Only what the
 * review needs is extracted: which lines each file gained, and how big the
 * change is.
 */
export function parseDiff(diff: string): ParsedDiff {
  const addedLines = new Map<string, Set<number>>();
  let changedLineCount = 0;
  let file: string | null = null;
  let newLine = 0;
  let inHunk = false;

  for (const line of diff.split('\n')) {
    if (line.startsWith('diff --git ')) {
      file = null;
      inHunk = false;
      continue;
    }
    if (!inHunk && line.startsWith('+++ ')) {
      // "+++ /dev/null" is a deleted file: nothing was added to it.
      file = line.startsWith('+++ b/') ? line.slice('+++ b/'.length) : null;
      continue;
    }
    const hunk = HUNK_HEADER.exec(line);
    if (hunk) {
      newLine = Number(hunk[1]);
      inHunk = true;
      continue;
    }
    if (!inHunk) continue;

    if (line.startsWith('+')) {
      changedLineCount += 1;
      if (file !== null) {
        const lines = addedLines.get(file) ?? new Set<number>();
        lines.add(newLine);
        addedLines.set(file, lines);
      }
      newLine += 1;
    } else if (line.startsWith('-')) {
      changedLineCount += 1;
    } else if (line.startsWith(' ')) {
      newLine += 1;
    }
    // "\ No newline at end of file" and blank separators change nothing.
  }

  return { addedLines, changedLineCount };
}
