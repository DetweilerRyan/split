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

/** That the hook formatted `files` in place. Not a failure: they need only reading again. */
export function reformatted(files: readonly string[]): string {
  return `The hook formatted ${listed(files)} in place, as \`npm run format\` would.`;
}

/** That formatting failed, as `output` says, on files it then leaves as they are. */
export function formatFails(output: string): string {
  return `Formatting fails, so the files it names stay as they are:\n${tail(output, 40)}`;
}

export function lintFails(output: string): string {
  return `\`npm run lint\` fails. Fix it first:\n${tail(output, 40)}`;
}

export function typecheckFails(output: string): string {
  return `\`npm run typecheck\` fails. Fix it first:\n${tail(output, 40)}`;
}

/** Why the tests and oxCrap didn't run: lint or the type check fails. A follow-up stop runs them. */
export const GATED =
  "The tests and oxCrap didn't run, since lint or the type check fails. Once you've fixed it, the hook runs them all when you stop.";

/** Why they didn't run at a follow-up stop, which gets no further round in this turn. */
export const GATED_AGAIN =
  "The tests and oxCrap didn't run, since lint or the type check still fails. They run at your next stop after this turn that changes a file.";

/**
 * That the session's last stop didn't finish, killed at its time limit or otherwise, so the hook
 * treats it as a crash: it no longer checks what changed before it.
 */
export const INTERRUPTED =
  "The hook's last stop didn't finish, so it may have reached its 180 s time limit. This stop checks only what changed since then; the definition of done checks the rest.";

/** That `tests` fail, how to run them again with `again`, Vitest's arguments, and its `output`. */
export function testsFail(tests: string, again: readonly string[], output: string): string {
  const shown = `npx vitest ${again.map(quoted).join(' ')}`;
  const printed = output.replace(/^JSON report written to .*$/m, '').trim();
  return `${tests} fail. Run them again with \`${shown}\`:\n${tail(printed, 60)}`;
}

/** Why oxCrap didn't score `files`, which have changed: a test failed. */
export function unscored(files: readonly string[]): string {
  return `oxCrap didn't score ${listed(files)}, since a test this stop ran fails. It scores ${files.length > 1 ? 'them' : 'it'} at the next stop whose tests all pass.`;
}

/** oxCrap's `output` on the changed files, and `full`, the command that scores them in full. */
export function crapFindings(full: string, output: string): string {
  return `oxCrap reports on the changed files, with the coverage of only the tests the hook ran; \`${full}\` scores them with every test's:\n${tail(output, 80)}`;
}

/** That no test the hook ran loads `files`, which `full` scores instead. */
export function notLoaded(files: readonly string[], full: string): string {
  return `No test this stop ran loads ${listed(files)}; \`${full}\` scores ${files.length > 1 ? 'them' : 'it'}.`;
}

/**
 * The sections of the advice, each a list, in the order the advice gives them, which is the order
 * a stop runs its checks in. `reformatted` is no failure: it's given only with another section.
 */
export type Sections = {
  readonly interrupted: readonly string[];
  readonly reformatted: readonly string[];
  readonly format: readonly string[];
  readonly lint: readonly string[];
  readonly typecheck: readonly string[];
  readonly gated: readonly string[];
  readonly tests: readonly string[];
  readonly unscored: readonly string[];
  readonly crap: readonly string[];
};

/** No sections, for a stop to add its own to. */
export const NONE: Sections = {
  interrupted: [],
  reformatted: [],
  format: [],
  lint: [],
  typecheck: [],
  gated: [],
  tests: [],
  unscored: [],
  crap: [],
};

/**
 * The advice for Claude: each section in order, then what the hook compared with, `since`, and
 * the last line. Nothing when no section but `reformatted` has anything.
 */
export function advice(sections: Sections, since: string): string | undefined {
  const failures = [
    ...sections.format,
    ...sections.lint,
    ...sections.typecheck,
    ...sections.gated,
    ...sections.tests,
    ...sections.unscored,
    ...sections.crap,
  ];
  if (sections.interrupted.length + failures.length === 0) return undefined;
  return `${[...sections.interrupted, ...sections.reformatted, ...failures].join('\n\n')}\n\nThe hook checked only what changed since ${since}; the definition of done runs every check.\nThis is advice; the definition of done fails on each of these.`;
}
