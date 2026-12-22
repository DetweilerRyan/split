#!/usr/bin/env node
// Runs the motion tests this branch's changes could affect, in both browsers, as changed-tests.ts
// chooses them. With none to run, it says so and exits 0.
// docs/engineering/testing/motion-testing.md#running-them says when to run it; its sidecar says why
// it chooses as it does, and what that misses.
//
// Usage: npm run test:motion:changed
// Node runs this as TypeScript by stripping the types, so use only syntax that erases.

import { runChanged, type Suite } from './changed-tests.ts';
import { isMotionTest } from './stop-hook/select.ts';

export const MOTION: Suite = {
  called: { one: 'motion test', many: 'motion tests' },
  script: 'test:motion',
  isTest: isMotionTest,
  // tsconfig.json is one since rev-dep follows no `@/` import when it can't read it, and says
  // nothing. The scheduler is one since it times what motion tests check.
  shared: [
    'app/browser-tests.setup.ts',
    'app/index.css',
    'postcss.config.js',
    'src/utils/scheduler.ts',
    'tsconfig.json',
    'vitest.config.ts',
  ],
  sharedFolders: [],
  // Most motion tests load code from these, and it seldom moves anything.
  quietFolders: ['src/domain', 'src/services', 'src/sync', 'src/utils'],
  // Those that render the page and start its view transitions, those that make its styles, and
  // those that drive the browsers and set their versions.
  packages: [
    'babel-plugin-react-compiler',
    'react',
    'react-dom',
    '@tailwindcss/postcss',
    'tailwindcss',
    '@vitest/browser-playwright',
    'playwright',
    'vitest',
    'vitest-browser-react',
  ],
};

// Run when called as a program; a test only imports what it checks.
if (import.meta.main) process.exitCode = runChanged(MOTION);
