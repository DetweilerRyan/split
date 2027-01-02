#!/usr/bin/env node
// Runs every tooling test, then oxCrap's score of its own code, when this branch changes a path
// they depend on, as changed-tests.ts finds the changes. Otherwise it says so and exits 0.
// docs/engineering/testing/tooling-testing.md#running-them says when to run it, and when to add a
// path here; its sidecar says why it runs all or none, and what that misses.
//
// Usage: npm run test:tooling:changed
// Node runs this as TypeScript by stripping the types, so use only syntax that erases.

import { runChanged, type Suite } from './changed-tests.ts';
import { MOTION } from './motion-tests.ts';
import { SERVICE } from './service-tests.ts';
import { TOOLING } from './stop-hook/select.ts';
import { STORIES } from './story-tests.ts';

export const TOOLING_TESTS: Suite = {
  called: { one: 'tooling test', many: 'tooling tests' },
  script: 'test:tooling:scored',
  // None is chosen on its own. A real test runs its module as a program, and reads files it doesn't
  // import, so what a test loads can't say which tests a change needs.
  isTest: () => false,
  // The app's test that vitest.config.ts's real test runs, which fails with any file it loads.
  shared: ['src/utils/retainedCache.test.ts'],
  // A file below counts for itself, not for what it loads. Each is named for what a tooling test
  // does with that file, and the app's code it loads is no part of that.
  sharedPaths: [
    // Tooling and its tests, as the stop hook counts them.
    ...TOOLING,
    // Every tool's installed version. The other suites' real tests read it too, for the packages
    // their scripts name.
    'package-lock.json',
    // What its own real test and property-soak's run as their subject.
    'vitest.config.ts',
    // What typecheck's real test checks a project with.
    'tsconfig.json',
    // The app's oxCrap config, which vitest.config.ts's real test and the stop hook's score with.
    '.oxcraprc.json',
    // What this script's real test reads, to check that a push to main runs every tooling test.
    '.github/workflows/ci.yml',
    // What the other suites' scripts name: a real test of each checks that every path exists. One
    // that a tooling test reads for itself too has an entry above.
    ...[MOTION, STORIES, SERVICE].flatMap((suite) => [...suite.shared, ...suite.sharedPaths]),
  ],
  quietFolders: [],
  // None: package-lock.json is above, so any package's change runs them all. The tooling tests run
  // most of the tools the repository installs.
  packages: [],
};

// Run when called as a program; a test only imports what it checks.
if (import.meta.main) process.exitCode = runChanged(TOOLING_TESTS);
