#!/usr/bin/env node
// The Claude Code Stop hook in .claude/settings.json, which also runs it when a session starts.
// README.md beside this file says what it does. This file only reads the hook's input, records a
// session's start with changes.ts, runs run.ts at a stop with the real tools in tools.ts, and
// prints; the modules beside it do the work.
//
// Usage: node scripts/stop-hook/stop-hook.ts, with the hook's JSON input on stdin.
// Node runs this as TypeScript by stripping the types, so use only syntax that erases: no enums,
// namespaces or parameter properties.

import { readFileSync } from 'node:fs';

import { failure } from './advice.ts';
import { type HookInput, parseInput } from './input.ts';
import type { Outcome } from './run.ts';

/** The hook's input on stdin, which is empty when written by hand with nothing. */
function readInput(): HookInput {
  const stdin = readFileSync(0, 'utf8').trim();
  return parseInput(stdin !== '' ? JSON.parse(stdin) : {});
}

// Each module that does the work is imported only when it's needed, so a package missing from
// node_modules, as before `npm ci`, is reported as the hook's other failures are, and never
// crashes it.

/**
 * Records the working copy as a session starts. changes.ts needs only git, so it records even
 * without the packages. A failure goes to standard error, not to Claude: a starting session has
 * done nothing yet to advise on, and its first stop falls back to the merge base.
 */
async function start(input: HookInput, cwd: string): Promise<Outcome> {
  try {
    const { recordStart } = await import('./changes.ts');
    recordStart(cwd, input.session_id);
    return {};
  } catch (error) {
    return { error: failure(error) };
  }
}

/** The advice at a stop, or why the hook couldn't run, as advice too. */
async function stop(input: HookInput, cwd: string): Promise<Outcome> {
  try {
    const [{ run }, { tools }] = await Promise.all([import('./run.ts'), import('./tools.ts')]);
    return run(input, cwd, tools);
  } catch (error) {
    return { advice: failure(error) };
  }
}

/** What to print for the hook's input on stdin. */
async function outcome(): Promise<Outcome> {
  let input: HookInput;
  try {
    input = readInput();
  } catch (error) {
    // Not to Claude: input it can't read may be a SessionStart's, whose output would go into the
    // session's context as it starts.
    return { error: failure(error) };
  }
  const cwd = input.cwd ?? process.cwd();
  return input.event === 'SessionStart' ? start(input, cwd) : stop(input, cwd);
}

const { advice, error } = await outcome();
if (error !== undefined) console.error(error);
if (advice !== undefined) {
  console.log(
    JSON.stringify({ hookSpecificOutput: { hookEventName: 'Stop', additionalContext: advice } }),
  );
}
