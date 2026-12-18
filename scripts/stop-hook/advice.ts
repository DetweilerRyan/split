// What the hook tells Claude: the text of each section of its advice, and their order.
// Node runs this as TypeScript by stripping the types, so use only syntax that erases: no enums,
// namespaces or parameter properties.

import { quoted } from './command.ts';

/** The last `lines` lines of `text`. */
function tail(text: string, lines: number) {
  return text.split('\n').slice(-lines).join('\n');
}

/** `files`, each quoted as a shell takes it, separated by commas. */
function listed(files: readonly string[]) {
  return files.map(quoted).join(', ');
}

/** What the hook says when it has neither a record nor `main` to compare with. */
export const NO_BASELINE = "The Stop hook couldn't find origin/main or main to compare with.";

/** Whether `error` says a module couldn't be found: a package missing from node_modules. */
function missingModule(error: unknown) {
  const code: unknown =
    typeof error === 'object' && error !== null && 'code' in error ? error.code : undefined;
  return code === 'ERR_MODULE_NOT_FOUND' || code === 'MODULE_NOT_FOUND';
}

/** Why the hook couldn't run, from what it threw, and what to do when a package is missing. */
export function failure(error: unknown): string {
  const why = `The Stop hook couldn't run: ${error instanceof Error ? error.message : String(error)}`;
  return missingModule(error) ? `${why}\nRun \`npm ci\` to install the packages it needs.` : why;
}

export function lintFails(output: string): string {
  return `\`npm run lint\` fails. Fix it first:\n${tail(output, 40)}`;
}

export function entryImportsFail(output: string): string {
  return `\`npm run check:entry-imports\` fails:\n${tail(output, 40)}`;
}

/** That `tests` fail, how to run them again with `again`, Vitest's arguments, and its `output`. */
export function testsFail(tests: string, again: readonly string[], output: string): string {
  const shown = `npx vitest ${again.map(quoted).join(' ')}`;
  const printed = output.replace(/^JSON report written to .*$/m, '').trim();
  return `${tests} fail. Run them again with \`${shown}\`:\n${tail(printed, 60)}`;
}

/** Why oxCrap didn't score `files`, which have changed. */
export function unscored(files: readonly string[]): string {
  return `oxCrap didn't score ${listed(files)}, since a test run that fails writes no coverage report.`;
}

/** oxCrap's `output` on the changed files, and `full`, the command that scores them in full. */
export function crapFindings(full: string, output: string): string {
  return `oxCrap reports on the changed files, with the coverage of only the tests the hook ran; \`${full}\` scores them with every test's:\n${tail(output, 80)}`;
}

/** That no test the hook ran loads `files`, which `full` scores instead. */
export function notLoaded(files: readonly string[], full: string): string {
  return `No test this stop ran loads ${listed(files)}; \`${full}\` scores ${files.length > 1 ? 'them' : 'it'}.`;
}

/** The sections of the advice, each a list, in the order the advice gives them. */
export type Sections = {
  readonly lint: readonly string[];
  readonly tests: readonly string[];
  readonly unscored: readonly string[];
  readonly crap: readonly string[];
  readonly entryImports: readonly string[];
};

/**
 * The advice for Claude: each section in order, then what the hook compared with, `since`, and
 * the last line. Nothing when there's no section.
 */
export function advice(sections: Sections, since: string): string | undefined {
  const all = [
    ...sections.lint,
    ...sections.tests,
    ...sections.unscored,
    ...sections.crap,
    ...sections.entryImports,
  ];
  if (all.length === 0) return undefined;
  return `${all.join('\n\n')}\n\nThe hook checked only what changed since ${since}; the definition of done runs every check.\nThis is advice; the definition of done fails on each of these.`;
}
