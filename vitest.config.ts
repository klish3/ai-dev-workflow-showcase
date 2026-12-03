import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const packages = ['prompt-library', 'any-sentinel', 'a11y-prompt-hook', 'pr-review-bot'];

export default defineConfig({
  resolve: {
    // Tests run against source, so no build is needed before `pnpm test`.
    alias: {
      '@tawanda/prompt-library': fileURLToPath(
        new URL('./packages/prompt-library/src/index.ts', import.meta.url),
      ),
    },
  },
  test: {
    projects: packages.map((name) => ({
      extends: true,
      test: {
        name,
        include: [`packages/${name}/test/**/*.test.ts`],
      },
    })),
  },
});
