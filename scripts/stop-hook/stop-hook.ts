#!/usr/bin/env node
// The Claude Code Stop hook in .claude/settings.json, which also runs it when a session starts.
// README.md beside this file says what it does. This file only reads the hook's input, runs
// run.ts with the real tools in tools.ts, and prints; the modules beside it do the work.
//
// Usage: node scripts/stop-hook/stop-hook.ts, with the hook's JSON input on stdin.
// Node runs this as TypeScript by stripping the types, so use only syntax that erases: no enums,
// namespaces or parameter properties.

import { readFileSync } from 'node:fs';

import { failure } from './advice.ts';
import { parseInput } from './input.ts';
import type { Outcome } from './run.ts';

/** What to print for the hook's input on stdin. */
async function outcome(): Promise<Outcome> {
  let json: unknown;
  try {
    const stdin = readFileSync(0, 'utf8').trim();
    json = stdin !== '' ? JSON.parse(stdin) : {};
  } catch (error) {
    // Not to Claude: input it can't read may be a SessionStart's, whose output would go into the
    // session's context as it starts.
    return { error: failure(error) };
  }
  try {
    // Imported here, so a package missing from node_modules, as before `npm ci`, is reported as
    // the hook's other failures are, and never crashes it.
    const [{ run }, { tools }] = await Promise.all([import('./run.ts'), import('./tools.ts')]);
    return run(json, process.cwd(), tools);
  } catch (error) {
    const event = parseInput(json).event;
    return event === 'SessionStart' ? { error: failure(error) } : { advice: failure(error) };
  }
}

const { advice, error } = await outcome();
if (error !== undefined) console.error(error);
if (advice !== undefined) {
  console.log(
    JSON.stringify({ hookSpecificOutput: { hookEventName: 'Stop', additionalContext: advice } }),
  );
}
