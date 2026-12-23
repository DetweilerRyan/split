#!/usr/bin/env node
// Runs the service tests this branch's changes could affect, each against a local copy of its
// service, as changed-tests.ts chooses them. With none to run, it says so and exits 0, and starts
// no copy, so it needs no Docker.
// docs/engineering/testing/service-testing.md#running-them says when to run it; its sidecar says
// why it chooses as it does, and what that misses.
//
// Usage: npm run test:service:changed
// Node runs this as TypeScript by stripping the types, so use only syntax that erases.

import { runChanged, type Suite } from './changed-tests.ts';

/** Whether a file is a service test, `<module>.service.test.ts`. */
export function isServiceTest(file: string): boolean {
  return file.endsWith('.service.test.ts');
}

export const SERVICE: Suite = {
  called: { one: 'service test', many: 'service tests' },
  script: 'test:service',
  isTest: isServiceTest,
  // The setup starts each service's local copy, and loads the file that names its image.
  // tsconfig.json is one since rev-dep follows no `@/` import when it can't read it, and says
  // nothing.
  shared: ['app/service-tests.global-setup.ts', 'tsconfig.json', 'vitest.config.ts'],
  // The functions the setup deploys to Convex's copy, which the tests call by name and never load.
  sharedFolders: ['convex'],
  // None: a service test checks what its module sends a service, wherever that's worked out.
  quietFolders: [],
  // Each service's own client, what a module reads the answers with, what its test builds a
  // document with, and what runs the tests. Convex's package also deploys the functions.
  packages: ['@liveblocks/node', 'convex', 'vitest', 'yjs', 'zod'],
};

// Run when called as a program; a test only imports what it checks.
if (import.meta.main) process.exitCode = runChanged(SERVICE);
