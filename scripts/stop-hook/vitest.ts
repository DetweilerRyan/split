// The Vitest runs a stop may make: what the advice calls each, the arguments it's run with, with
// or without coverage, and reading the JSON report of the tests a run ran.
// Node runs this as TypeScript by stripping the types, so use only syntax that erases: no enums,
// namespaces or parameter properties.

import { relative } from 'node:path';

import { command, type Result } from './command.ts';

/**
 * Turns a Vitest run's coverage off. The advice shows it in every app run, so a run Claude starts
 * again never replaces `coverage/`, the report `npm run oxcrap` reads.
 */
export const OFF = '--coverage.enabled=false';
const QUIET = '--passWithNoTests';

/** A Vitest run: what the advice calls its tests, and its arguments as the advice shows them. */
export type VitestRun = { readonly tests: string; readonly args: readonly string[] };

/** Each run a stop may make, in the order it makes them. */
export const RUNS = {
  unit: {
    tests: 'The unit tests the changes affect',
    args: ['related', '--run', '--project', 'unit', OFF, QUIET],
  },
  real: {
    tests: 'The real tests the changes affect',
    args: ['related', '--run', '--project', 'real', OFF, QUIET],
  },
  beside: {
    tests: 'The tests beside the changes',
    args: [
      'run',
      '--project',
      'unit',
      '--project',
      'browser (chromium)',
      '--project',
      'motion (chromium)',
      OFF,
      QUIET,
    ],
  },
  stories: {
    tests: 'The stories beside the changes',
    args: ['run', '--project', 'storybook', OFF, QUIET],
  },
  toolingUnit: {
    tests: 'The tooling unit tests the changes affect',
    args: ['related', '--run', '-c', 'vitest.tooling.config.ts', OFF, QUIET],
  },
  toolingReal: {
    tests: 'The tooling real tests the changes affect',
    args: ['related', '--run', '-c', 'vitest.tooling-real.config.ts', QUIET],
  },
  toolingBeside: {
    tests: 'The tooling real tests beside the changes',
    args: ['run', '-c', 'vitest.tooling-real.config.ts', QUIET],
  },
} as const satisfies Readonly<Record<string, VitestRun>>;

/** Where a run writes its coverage report, and arguments the advice doesn't show. */
export type Coverage = { readonly report: string; readonly extra?: readonly string[] };

/** The arguments as the advice shows them: coverage off. */
export function shown(run: VitestRun, files: readonly string[]): readonly string[] {
  return [...run.args, ...files];
}

/**
 * The arguments that run `run` on `files`. With `coverage`, coverage is on and its report goes in
 * the folder it names.
 */
export function argumentsOf(
  run: VitestRun,
  files: readonly string[],
  coverage?: Coverage,
): readonly string[] {
  if (coverage === undefined) return shown(run, files);
  return [
    ...run.args.filter((arg) => arg !== OFF),
    `--coverage.reportsDirectory=${coverage.report}`,
    ...(coverage.extra ?? []),
    ...files,
  ];
}

/** The test files a Vitest JSON report says it ran, from `root`, or none when it's no report. */
export function testsIn(root: string, report: unknown): readonly string[] {
  if (typeof report !== 'object' || report === null || !('testResults' in report)) return [];
  const results: unknown = report.testResults;
  if (!Array.isArray(results)) return [];
  return results.flatMap((result: unknown) =>
    typeof result === 'object' &&
    result !== null &&
    'name' in result &&
    typeof result.name === 'string'
      ? [relative(root, result.name).replaceAll('\\', '/')]
      : [],
  );
}

/** Runs Vitest in `root` with `args`, through npm, as `npm test` runs it, so the tests find the programs in node_modules/.bin. */
export function vitest(root: string, args: readonly string[]): Result {
  return command('npm', ['exec', '--no', '--', 'vitest', ...args], root);
}
