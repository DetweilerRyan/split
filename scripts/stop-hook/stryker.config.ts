// Mutation testing of the Stop hook, which `npm run test:mutation:stop-hook` and
// `npm run test:mutation:changed` run through scripts/mutation.ts. oxCrap's config,
// stryker.config.json, with the hook's own code, tests, reports and threshold, so the two can't
// drift apart in the rest. docs/engineering/testing/mutation-testing-practices.md says how to run it, and its
// sidecar why it's a config of its own.
// Node runs this as TypeScript by stripping the types, so use only syntax that erases.

import base from '../../stryker.config.json' with { type: 'json' };

export default {
  ...base,
  vitest: { ...base.vitest, configFile: 'scripts/stop-hook/vitest.mutation.config.ts' },
  mutate: [
    'scripts/stop-hook/*.ts',
    '!scripts/stop-hook/*.test.ts',
    '!scripts/stop-hook/*.testing.ts',
    '!scripts/stop-hook/*.setup.ts',
    '!scripts/stop-hook/*.config.ts',
    // Only its real test reaches it, by starting the hook as a program, where no mutant is active, so
    // its mutants could only ever show as no coverage. The other modules hold what's worth testing.
    '!scripts/stop-hook/stop-hook.ts',
  ],
  // Half oxCrap's: most of these tests start git, so each runner keeps more than one process busy.
  concurrency: 4,
  thresholds: { ...base.thresholds, break: 99 },
  htmlReporter: { fileName: 'reports/mutation/stop-hook/mutation.html' },
  jsonReporter: { fileName: 'reports/mutation/stop-hook/mutation.json' },
};
