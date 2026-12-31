#!/usr/bin/env node
// The Claude Code PreToolUse hook in .claude/settings.json that refuses `gh pr ready` unless the
// pull request's description records a guide check of its code as it is now. It also prints the
// line that records one. README.md beside this file says what it does. This file only reads its
// input, runs the real git and gh, prints and exits; the modules beside it do the work.
//
// Usage: node scripts/ready-gate/ready-gate.ts, with the hook's JSON input on stdin
//        node scripts/ready-gate/ready-gate.ts --line [<base> [<head>]]
// Node runs this as TypeScript by stripping the types, so use only syntax that erases: no enums,
// namespaces or parameter properties.

import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

import { withoutRepository } from '../repository-variables.ts';
import { requireStarted } from '../spawned.ts';
import { codeDiffId, guideCheckLine, type Output } from './guide-check.ts';
import { type BashCall, bashCall } from './input.ts';
import { readyCalls } from './ready-calls.ts';

/** How long git or gh may take, so the hook answers well inside its own time limit. */
const PROGRAM_MS = 20_000;

/** Runs the real `program`, on the repository `cwd` is in, whatever one the environment names. */
function run(program: 'git' | 'gh', args: readonly string[], cwd: string, input?: string): Output {
  const result = spawnSync(program, args, {
    cwd,
    input,
    encoding: 'utf8',
    timeout: PROGRAM_MS,
    maxBuffer: 256 * 1024 * 1024,
    env: { ...withoutRepository(process.env), NO_COLOR: '1' },
  });
  requireStarted(program, result.error);
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

/** Prints the line for the code `head` changes since `base`, for whoever checked that diff. */
function printLine(base = 'origin/main', head = 'HEAD'): void {
  const id = codeDiffId(run, process.cwd(), base, head);
  console.log(
    id === undefined
      ? `"${head}" changes no file but Markdown since "${base}", so it needs no guide check.`
      : guideCheckLine(id),
  );
}

/** The Bash call in the hook's input, or nothing when the input isn't JSON or holds no command. */
function callIn(stdin: string): BashCall | undefined {
  try {
    return bashCall(JSON.parse(stdin));
  } catch (error) {
    // Not refused: input the hook can't read shows it no `gh pr ready`, and it runs before every
    // Bash call.
    const why = error instanceof Error ? error.message : String(error);
    console.error(`The ready gate couldn't read its input as JSON, so it let the call run: ${why}`);
    return undefined;
  }
}

/**
 * The hook: sets exit code 2, with the reason on standard error, to refuse the Bash call on stdin,
 * and leaves it 0 to let the call run.
 */
async function gate(): Promise<void> {
  const stdin = readFileSync(0, 'utf8');
  // Nearly every command ends here, before the JSON is read.
  if (!stdin.includes('ready')) return;
  const call = callIn(stdin);
  const calls = call === undefined ? [] : readyCalls(call.command);
  if (call === undefined || calls.length === 0) return;
  // From here a `gh pr ready` is about to run, so whatever fails refuses it. gate.ts is imported
  // only now, so a package missing from node_modules stops no other command.
  try {
    const { verdict } = await import('./gate.ts');
    const result = verdict(calls, call.cwd ?? process.cwd(), run);
    if (result.kind === 'allowed') return;
    console.error(result.reason);
  } catch (error) {
    console.error('The ready gate refused `gh pr ready`, since the gate itself failed:', error);
  }
  process.exitCode = 2;
}

const [mode, base, head] = process.argv.slice(2);
if (mode === '--line') {
  try {
    printLine(base, head);
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  }
} else await gate();
