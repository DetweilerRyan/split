import { spawnSync } from 'node:child_process';

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { CHARACTERS, wordOf } from './ready-calls.testing.ts';
import { simpleCommands } from './ready-calls.ts';

/** An environment that names nothing but what Node's types ask for. */
const BARE = { NODE_ENV: 'test' } as const;

/** What may follow a command's words without changing them, or what bash prints for them. */
const tails = fc.constantFrom('', ' 2>&1', ' 2>/dev/null', ' </dev/null 3>&1', ' # weigh "it');

describe('simpleCommands', () => {
  it('reads a command’s words as bash does', () => {
    fc.assert(
      fc.property(
        fc.array(wordOf(fc.string({ unit: fc.constantFrom(...CHARACTERS), maxLength: 6 })), {
          minLength: 1,
          maxLength: 4,
        }),
        tails,
        (words, tail) => {
          // bash prints each word it was given, with a NUL after it.
          const line = `printf '%s\\0' ${words.map(({ text }) => text).join(' ')}${tail}`;
          // Only a path, so nothing this machine's environment names, such as BASH_ENV, is run.
          const bash = spawnSync('bash', ['--norc', '--noprofile', '-c', line], {
            encoding: 'utf8',
            env: { ...BARE, PATH: process.env.PATH },
          });
          const given = bash.stdout.split('\0').slice(0, -1);

          expect({ stderr: bash.stderr, given }).toStrictEqual({
            stderr: '',
            given: words.map(({ value }) => value),
          });
          expect(simpleCommands(line)).toStrictEqual([['printf', String.raw`%s\0`, ...given]]);
        },
      ),
    );
  });
});
