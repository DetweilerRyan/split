import { defineConfig } from 'vitest/config';

import real from '../../vitest.tooling-real.config.ts';

// The Stop hook's tests as Stryker runs them (stryker.config.ts beside this file): its unit tests
// and its real tests together, since most of its git logic is tested only by real ones. One flat
// config with no `projects`, which Stryker's Vitest runner can't choose between and can score
// wrongly. No other run uses it: `npm run test:tooling` runs these tests through the two tooling
// configs. Why is in docs/engineering/testing/mutation-testing-practices.meta.md.
export default defineConfig({
  ...real,
  test: {
    ...real.test,
    name: 'stop-hook-mutation',
    include: ['scripts/stop-hook/*.test.ts'],
    // In this order, one after the other: the second sets a `GIT_*` variable, which the first, run
    // after it or beside it, could delete.
    sequence: { setupFiles: 'list' },
    setupFiles: ['scripts/git-environment.setup.ts', 'scripts/stop-hook/mutation.setup.ts'],
  },
});
