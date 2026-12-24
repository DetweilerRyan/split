import { fileURLToPath } from 'node:url';

import { defineConfig } from 'vitest/config';

// The shared document's own tests, which `npm run test:mutation:merge` runs against each bug it
// plants in this folder. stryker.config.json, beside this file, says where it plants them and the
// score it must reach. One flat config with no `projects`, which Stryker's Vitest runner can't
// choose between. No other run uses it: `npm test` runs these tests through vitest.config.ts.
export default defineConfig({
  resolve: { alias: { '@': fileURLToPath(new URL('../..', import.meta.url)) } },
  test: { include: ['src/utils/shared-document/*.test.ts'], testTimeout: 60_000, bail: 1 },
});
