import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { CHARACTERS, type Word, wordOf } from './ready-calls.testing.ts';
import { type ReadyCall, readyCalls, simpleCommands } from './ready-calls.ts';

const noise = fc.string({ unit: fc.constantFrom(...CHARACTERS) });
/** Text that isn't a command, though it may read like `gh pr ready`. */
const aside = fc.oneof(
  fc.constantFrom('gh pr ready', 'gh pr ready 12', 'cd ../depot'),
  fc.string({ unit: fc.constantFrom(...CHARACTERS.filter((character) => character !== '\n')) }),
);

/** A command with the text that writes it, and what it adds to the answer. */
type Command = {
  readonly words: readonly Word[];
  readonly folder?: string | undefined;
  readonly call?: Omit<ReadyCall, 'folders'> | undefined;
};

/** Any other command: words of noise, one of which may hold `gh pr ready` as a single word. */
const other: fc.Arbitrary<Command> = fc
  .array(wordOf(fc.oneof(noise, fc.constantFrom('gh pr ready 12', 'pr', 'ready'))), {
    minLength: 1,
    maxLength: 4,
  })
  .map((words) => ({ words }));

/** A command that only looks like `gh pr ready`. */
const lookalike: fc.Arbitrary<Command> = fc
  .constantFrom<readonly string[]>(
    ['gh', 'pr', 'view', '12'],
    ['gh', 'pr', 'readying', '12'],
    ['gh', 'issue', 'ready', '12'],
    ['ugh', 'pr', 'ready', '12'],
    ['gh', 'pr'],
  )
  .chain((values) => fc.tuple(...values.map((value) => wordOf(fc.constant(value)))))
  .map((words) => ({ words }));

/** A `cd`, which the calls after it record. */
const move: fc.Arbitrary<Command> = fc
  .tuple(wordOf(fc.constant('cd')), wordOf(fc.constantFrom('../depot', '/tmp/first class', 'a')))
  .map(([cd, folder]) => ({ words: [cd, folder], folder: folder.value }));

/** A `gh pr ready`, behind any wrapper, with or without a pull request, a repository and `--undo`. */
const ready: fc.Arbitrary<Command> = fc
  .record({
    wrapper: fc.constantFrom<readonly string[]>(
      [],
      ['timeout', '60'],
      ['env', 'GH_PAGER='],
      ['if'],
    ),
    gh: fc.constantFrom('gh', '/usr/bin/gh', './gh'),
    pullRequest: fc.option(fc.constantFrom('12', 'post/parcels', 'https://example.test/pull/12'), {
      nil: undefined,
    }),
    repository: fc.option(
      fc.constantFrom<readonly string[]>(
        ['-R', 'post/depot'],
        ['--repo', 'post/depot'],
        ['--repo=post/depot'],
        ['-Rpost/depot'],
      ),
      { nil: undefined },
    ),
    undo: fc.constantFrom<readonly string[]>([], ['--undo=false'], ['--undo'], ['--undo=true']),
    flagsFirst: fc.boolean(),
  })
  .chain(({ wrapper, gh, pullRequest, repository, undo, flagsFirst }) => {
    const flags = [...undo, ...(repository ?? [])];
    const named = pullRequest === undefined ? [] : [pullRequest];
    const given = flagsFirst ? [...flags, ...named] : [...named, ...flags];
    const draft = undo.includes('--undo') || undo.includes('--undo=true');
    return fc
      .tuple(
        ...[...wrapper, gh, 'pr', 'ready', ...given].map((value) => wordOf(fc.constant(value))),
      )
      .map((words) => ({
        words,
        ...(draft
          ? {}
          : {
              call: {
                pullRequest,
                repository: repository === undefined ? undefined : 'post/depot',
              },
            }),
      }));
  });

/** What ends a line of commands: nothing, a comment, or a here-document with its text. */
const ending = fc.oneof(
  fc.constant(''),
  aside.map((text) => ` # ${text}`),
  fc
    .tuple(fc.constantFrom("<<'END'", '<<END', '<<-"END"'), fc.array(aside))
    .map(
      ([opener, body]) => ` ${opener}\n${[...body.map((text) => `> ${text}`), 'END'].join('\n')}`,
    ),
);

/**
 * What a command may sit inside without changing its words: nothing, a subshell, backticks, or
 * `$(…)`, whose `$` the reader takes as a command of one word before it.
 */
const insides = fc.constantFrom(
  { open: '', close: '', before: [] },
  { open: '( ', close: ' )', before: [] },
  { open: '`', close: '`', before: [] },
  { open: '$(', close: ')', before: [['$']] },
  { open: 'total=$( ', close: ' )', before: [['total=$']] },
);

/** Commands with the text that runs them one after another, and nothing else. */
const lines = fc
  .array(
    fc.tuple(
      fc.array(
        fc.record({
          command: fc.oneof(other, lookalike, move, ready),
          blank: fc.constantFrom(' ', '  ', '\t', ' \\\n  '),
          redirection: fc.constantFrom('', ' 2>&1', ' >/dev/null', ' 2> "a b"', ' <in >>out'),
          inside: insides,
          operator: fc.constantFrom(';', ' ; ', '&&', ' || ', '|', ' & ', ' |& '),
        }),
        { minLength: 1, maxLength: 3 },
      ),
      ending,
    ),
    { maxLength: 4 },
  )
  .map((written) => ({
    // A `cd` inside a subshell moves nothing after it, so it adds no folder.
    commands: written.flatMap(([parts]) =>
      parts.map(({ command, inside }) =>
        inside.open === '' ? command : { ...command, folder: undefined },
      ),
    ),
    words: written.flatMap(([parts]) =>
      parts.flatMap(({ command, inside }) => [
        ...inside.before,
        command.words.map(({ value }) => value),
      ]),
    ),
    text: written
      .map(
        ([parts, end]) =>
          parts
            .map(
              ({ command, blank, redirection, inside }) =>
                inside.open +
                command.words.map(({ text }) => text).join(blank) +
                redirection +
                inside.close,
            )
            .reduce((line, part, at) => line + (parts[at - 1]?.operator ?? '') + part, '') + end,
      )
      .join('\n'),
  }));

describe('simpleCommands', () => {
  it('reads back each command’s words, however they are quoted, joined, redirected and nested', () => {
    fc.assert(
      fc.property(lines, ({ words, text }) => {
        expect(simpleCommands(text)).toStrictEqual(words);
      }),
    );
  });
});

describe('readyCalls', () => {
  it('finds each gh pr ready that marks a pull request ready, with the folders moved to before it, and nothing else', () => {
    fc.assert(
      fc.property(lines, ({ commands, text }) => {
        const expected = commands.flatMap(({ call }, at) =>
          call === undefined
            ? []
            : [
                {
                  ...call,
                  folders: commands.slice(0, at).flatMap(({ folder }) => folder ?? []),
                },
              ],
        );
        expect(readyCalls(text)).toStrictEqual(expected);
      }),
    );
  });
});
