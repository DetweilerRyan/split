import { matchesGlob } from 'node:path';

import { describe, expect, it } from 'vitest';

import { changedRanges, diffArgs, mutated, SCOPES } from './mutation.ts';
import stopHookConfig from './stop-hook/stryker.config.ts';

function diff(file: string, hunks: readonly string[]) {
  return [`diff --git a/${file} b/${file}`, `--- a/${file}`, `+++ b/${file}`, ...hunks].join('\n');
}

describe('changedRanges', () => {
  it('gives each added or changed run of lines as file:start-end', () => {
    const text = diff('scripts/oxcrap/check.ts', [
      '@@ -10,2 +10,3 @@ export function check',
      '+a',
      '@@ -40 +41 @@',
      '+b',
    ]);
    expect(changedRanges(SCOPES.oxcrap, text)).toEqual([
      'scripts/oxcrap/check.ts:10-12',
      'scripts/oxcrap/check.ts:41-41',
    ]);
  });

  it('leaves out a hunk that only deletes lines, since nothing is left to mutate', () => {
    expect(
      changedRanges(SCOPES.oxcrap, diff('scripts/oxcrap/check.ts', ['@@ -5,3 +4,0 @@'])),
    ).toEqual([]);
  });

  it('leaves out tests, the feature contract, deleted files and files outside oxCrap', () => {
    const text = [
      diff('scripts/oxcrap/check.test.ts', ['@@ -1 +1 @@']),
      diff('scripts/oxcrap/features/steps/oxcrap.steps.ts', ['@@ -1 +1 @@']),
      diff('src/domain/receipt/math.ts', ['@@ -1 +1 @@']),
      [
        'diff --git a/scripts/oxcrap/old.ts b/scripts/oxcrap/old.ts',
        '--- a/scripts/oxcrap/old.ts',
        '+++ /dev/null',
        '@@ -1,3 +0,0 @@',
      ].join('\n'),
    ].join('\n');
    expect(changedRanges(SCOPES.oxcrap, text)).toEqual([]);
  });

  it('reads a path with a space, which git ends with a tab', () => {
    const text = [
      'diff --git a/scripts/oxcrap/a b.ts b/scripts/oxcrap/a b.ts',
      '--- a/scripts/oxcrap/a b.ts\t',
      '+++ b/scripts/oxcrap/a b.ts\t',
      '@@ -1 +1 @@',
    ].join('\n');
    expect(changedRanges(SCOPES.oxcrap, text)).toEqual(['scripts/oxcrap/a b.ts:1-1']);
  });

  it('never counts a hunk against the file before it, if a path can’t be read', () => {
    const text = [
      diff('scripts/oxcrap/check.ts', ['@@ -1 +1 @@']),
      'diff --git "a/scripts/oxcrap/\\303\\251.ts" "b/scripts/oxcrap/\\303\\251.ts"',
      '+++ "b/scripts/oxcrap/\\303\\251.ts"',
      '@@ -50 +50 @@',
    ].join('\n');
    expect(changedRanges(SCOPES.oxcrap, text)).toEqual(['scripts/oxcrap/check.ts:1-1']);
  });

  it('gives each scope only its own code’s lines', () => {
    const text = [
      diff('scripts/oxcrap/check.ts', ['@@ -1 +1 @@']),
      diff('scripts/stop-hook/changes.ts', ['@@ -7,0 +8,2 @@']),
      diff('scripts/stop-hook/changes.real.test.ts', ['@@ -1 +1 @@']),
    ].join('\n');
    expect(changedRanges(SCOPES.stopHook, text)).toEqual(['scripts/stop-hook/changes.ts:8-9']);
    expect(changedRanges(SCOPES.oxcrap, text)).toEqual(['scripts/oxcrap/check.ts:1-1']);
  });
});

describe('mutated', () => {
  // `--mutate` replaces the config's own list, so a changed-lines run has to leave out the same files.
  it.each([
    ['scripts/stop-hook/run.ts', true],
    ['scripts/stop-hook/run.test.ts', false],
    ['scripts/stop-hook/changes.real.test.ts', false],
    ['scripts/stop-hook/select.testing.ts', false],
    ['scripts/stop-hook/mutation.setup.ts', false],
    ['scripts/stop-hook/vitest.mutation.config.ts', false],
    ['scripts/stop-hook/stop-hook.ts', false],
    ['scripts/stop-hook/tools.ts', true],
    ['scripts/stop-hook/README.md', false],
    ['scripts/spawned.ts', false],
  ])('mutates the files of the hook its Stryker config does: %s, %s', (file, expected) => {
    const kept = stopHookConfig.mutate.filter((glob) => !glob.startsWith('!'));
    const left = stopHookConfig.mutate.filter((glob) => glob.startsWith('!'));
    expect(mutated(SCOPES.stopHook, file)).toBe(expected);
    expect(
      kept.some((glob) => matchesGlob(file, glob)) &&
        !left.some((glob) => matchesGlob(file, glob.slice(1))),
    ).toBe(expected);
  });
});

describe('diffArgs', () => {
  it('asks git for the scope’s folder only', () => {
    expect(diffArgs(SCOPES.stopHook, 'abc').slice(-3)).toEqual(['abc', '--', 'scripts/stop-hook']);
  });
});
