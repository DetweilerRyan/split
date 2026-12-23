import { fileURLToPath } from 'node:url';

import { defineConfig } from 'vitest/config';

// The shared document's own tests, which `npm run test:mutation:merge` runs against each bug it
// plants in it. stryker.merge.config.json says where it plants them, and the score it must reach.
export default defineConfig({
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  test: {
    include: ['src/utils/sharedDocument*.test.ts', 'src/utils/_shared-document/*.test.ts'],
    testTimeout: 60_000,
    bail: 1,
  },
});
