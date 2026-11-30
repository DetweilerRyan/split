import type { Actor } from './actor.ts';

/**
 * Everything the last run printed, with no colour codes, in the order it's read: standard output,
 * then standard error.
 */
export function theOutput(actor: Actor): string {
  const { stdout, stderr } = actor.recall('run');
  return `${stdout}${stderr}`;
}

/** What the last run printed on standard output. */
export function theStandardOutput(actor: Actor): string {
  return actor.recall('run').stdout;
}

/** What the last run printed on standard error. */
export function theStandardError(actor: Actor): string {
  return actor.recall('run').stderr;
}

/** What the last run exited with. */
export function theExitCode(actor: Actor): number | null {
  return actor.recall('run').status;
}
