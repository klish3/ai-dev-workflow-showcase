import { describe, expect, it } from 'vitest';
import { parseDiff } from '../src/diff.js';

const diff = [
  'diff --git a/src/a.ts b/src/a.ts',
  'index 111..222 100644',
  '--- a/src/a.ts',
  '+++ b/src/a.ts',
  '@@ -1,4 +1,5 @@',
  ' const one = 1;',
  '-const two = 3;',
  '+const two = 2;',
  '+const three = 3;',
  ' export { one };',
  '\\ No newline at end of file',
  '@@ -20,2 +21,3 @@ function tail() {',
  ' return one;',
  '+// done',
  ' }',
  'diff --git a/src/gone.ts b/src/gone.ts',
  'deleted file mode 100644',
  '--- a/src/gone.ts',
  '+++ /dev/null',
  '@@ -1,2 +0,0 @@',
  '-export const gone = true;',
  '-export const alsoGone = true;',
  'diff --git a/src/new.ts b/src/new.ts',
  'new file mode 100644',
  '--- /dev/null',
  '+++ b/src/new.ts',
  '@@ -0,0 +1,2 @@',
  '+++ counter;',
  '+export const fresh = true;',
].join('\n');

describe('parseDiff', () => {
  const parsed = parseDiff(diff);

  it('numbers added lines by their position in the new file', () => {
    expect([...(parsed.addedLines.get('src/a.ts') ?? [])]).toEqual([2, 3, 22]);
  });

  it('records nothing for a deleted file', () => {
    expect(parsed.addedLines.has('src/gone.ts')).toBe(false);
  });

  it('treats an added line that starts with ++ as content, not a file header', () => {
    expect([...(parsed.addedLines.get('src/new.ts') ?? [])]).toEqual([1, 2]);
  });

  it('counts added and removed lines', () => {
    expect(parsed.changedLineCount).toBe(8);
  });

  it('handles an empty diff', () => {
    expect(parseDiff('')).toEqual({ addedLines: new Map(), changedLineCount: 0 });
  });
});
