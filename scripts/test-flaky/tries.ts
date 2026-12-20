// The program test-flaky.ts starts for a run of one test: it makes several tries of it in one Vitest,
// since starting a Vitest takes far longer than a try. Vitest's own `repeats` makes its tries in one
// document, and reports their errors as one test's, without saying which try each is from.
//
// Usage: node scripts/test-flaky/tries.ts <tries> <what `vitest` would take, from `run` on>
//
// Each try is a Vitest run of its own, so it has a new document and new modules, or a new worker in
// Node, and Vitest's reporters see it end. Vitest ends the program on SIGTERM, and its browser with
// it. Once test-flaky.ts is killed, the program ends as it prints how its try went, which nothing is
// left to read. Node strips this file's types, as test-flaky.ts's.

import { createVitest, parseCLI } from 'vitest/node';

import type { RanModule } from './reporter.ts';

/**
 * Whether more tries are worth making after one that ran `modules`. test-flaky.ts refuses a name that
 * fits no test, or several in a project, from the first try's report. A try that failed outside any
 * test may run one next time.
 */
function namesOneTest(modules: readonly (RanModule & { readonly ok: () => boolean })[]): boolean {
  const ran = modules.map(
    ({ children }) =>
      [...children.allTests()].filter((test) => test.result().state !== 'skipped').length,
  );
  const ranNone = ran.every((count) => count === 0) && modules.every((module) => module.ok());
  return !ranNone && ran.every((count) => count <= 1);
}

async function main([tries, ...args]: readonly string[]): Promise<void> {
  const { filter, options } = parseCLI(['vitest', ...args]);
  const vitest = await createVitest({ ...options, watch: false });
  // The first try, as the `vitest` command makes its only run. It throws when no project takes the file.
  const { testModules } = await vitest.start(filter);
  const files = await vitest.globTestSpecifications(filter);
  for (let made = 1; namesOneTest(testModules) && made < Number(tries); made++) {
    await vitest.runTestSpecifications(files);
  }
  // As the `vitest` command ends: unlike `close`, it doesn't wait for ever for a server.
  await vitest.exit(true);
}

try {
  await main(process.argv.slice(2));
} catch (error) {
  console.error(error);
  process.exit(1);
}
