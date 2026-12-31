import { describe, expect, it } from 'vitest';

import { readyCalls, simpleCommands } from './ready-calls.ts';

describe('simpleCommands', () => {
  it('ends a command at each operator and line, on either side of a pipe included', () => {
    expect(
      simpleCommands('cd ../parcels && weigh --all | tail -3; stamp || bin & (post)\nseal'),
    ).toStrictEqual([
      ['cd', '../parcels'],
      ['weigh', '--all'],
      ['tail', '-3'],
      ['stamp'],
      ['bin'],
      ['post'],
      ['seal'],
    ]);
  });

  it('keeps a quoted string as one word, without its quotes', () => {
    expect(
      simpleCommands(`label -m "to: \\"the\\" depot; left" 'a | b' half'and'"half" ''`),
    ).toStrictEqual([['label', '-m', 'to: "the" depot; left', 'a | b', 'halfandhalf', '']]);
  });

  it('takes an escaped character as part of a word, and joins a continued line', () => {
    expect(simpleCommands('label first\\ class\\; \\#1 \\\n  second')).toStrictEqual([
      ['label', 'first class;', '#1', 'second'],
    ]);
  });

  it('leaves out a comment to its line’s end, but keeps a # inside a word', () => {
    expect(simpleCommands('weigh a#b # stamp it; post\nseal #now')).toStrictEqual([
      ['weigh', 'a#b'],
      ['seal'],
    ]);
  });

  it('leaves out each redirection, with its file descriptor and its file', () => {
    expect(
      simpleCommands('weigh 12 2>&1 >/dev/null < in.txt >> "out file" 3>&- <<< word'),
    ).toStrictEqual([['weigh', '12']]);
  });

  it('leaves out a here-document’s text, up to the line that ends it', () => {
    expect(
      simpleCommands("cat > notes.md <<'END' && stamp\nweigh it; post it\nEND\nseal"),
    ).toStrictEqual([['cat'], ['stamp'], ['seal']]);
  });

  it('ends a here-document at a last line indented with tabs', () => {
    expect(simpleCommands('cat <<-END\n\tweigh\n\tEND\nseal')).toStrictEqual([['cat'], ['seal']]);
  });

  it('leaves out the rest of the text when a here-document never ends', () => {
    expect(simpleCommands('cat <<END\nweigh\nseal')).toStrictEqual([['cat']]);
  });

  it('reads a command inside $(…) and inside backticks as a command of its own', () => {
    expect(simpleCommands('total=$(weigh 12) && echo `stamp`')).toStrictEqual([
      ['total=$'],
      ['weigh', '12'],
      ['echo'],
      ['stamp'],
    ]);
  });

  it('takes a quote that never closes as a character', () => {
    expect(simpleCommands("weigh 'it")).toStrictEqual([['weigh', "'it"]]);
  });

  it('reads nothing in a blank line', () => {
    expect(simpleCommands(' \t\r\n')).toStrictEqual([]);
  });
});

describe('readyCalls', () => {
  it('finds a call that names no pull request', () => {
    expect(readyCalls('gh pr ready')).toStrictEqual([
      { pullRequest: undefined, repository: undefined, folders: [] },
    ]);
  });

  it('finds a call inside a longer line, with its pull request and each folder moved to before it', () => {
    expect(
      readyCalls('cd ../parcels && cd depot; git push 2>&1 | tail -3 && gh pr ready 12 2>&1; cd /'),
    ).toStrictEqual([
      { pullRequest: '12', repository: undefined, folders: ['../parcels', 'depot'] },
    ]);
  });

  it.each([
    '(cd ../parcels && weigh) && gh pr ready',
    'weight=$(cd ../parcels && weigh); gh pr ready',
    'echo `cd ../parcels` && gh pr ready',
  ])('leaves out a cd inside a subshell the call is outside, as in %j', (line) => {
    expect(readyCalls(line)).toStrictEqual([
      { pullRequest: undefined, repository: undefined, folders: [] },
    ]);
  });

  it('keeps a cd for the calls inside its subshell, and each cd before the subshell', () => {
    expect(readyCalls('cd depot; (cd shelf; gh pr ready 12); gh pr ready 13')).toStrictEqual([
      { pullRequest: '12', repository: undefined, folders: ['depot', 'shelf'] },
      { pullRequest: '13', repository: undefined, folders: ['depot'] },
    ]);
  });

  it('counts a cd with no folder as one to the home folder', () => {
    expect(readyCalls('cd; gh pr ready')).toStrictEqual([
      { pullRequest: undefined, repository: undefined, folders: ['~'] },
    ]);
  });

  it.each([
    ['gh pr ready -R parcels/depot 12', '12'],
    ['gh pr ready --repo parcels/depot', undefined],
    ['gh pr ready 12 --repo=parcels/depot', '12'],
    ['gh pr ready -Rparcels/depot 12', '12'],
  ])('reads the repository %j names', (line, pullRequest) => {
    expect(readyCalls(line)).toStrictEqual([
      { pullRequest, repository: 'parcels/depot', folders: [] },
    ]);
  });

  it.each([
    'timeout 60 gh pr ready 12',
    'GH_PAGER= /usr/bin/gh pr ready 12',
    'if gh pr ready 12; then echo marked; fi',
    'echo $(gh pr ready 12)',
    'gh pr ready --undo=false 12',
    'gh pr ready "12"',
  ])('finds the call in %j', (line) => {
    expect(readyCalls(line)).toStrictEqual([
      { pullRequest: '12', repository: undefined, folders: [] },
    ]);
  });

  it.each([
    'gh pr ready --undo',
    'gh pr ready 12 --undo',
    'cd ../parcels && gh pr ready --undo=true 12',
  ])('finds none in %j, which makes a draft', (line) => {
    expect(readyCalls(line)).toStrictEqual([]);
  });

  it.each([
    'echo "now run gh pr ready 12"',
    "git commit -m 'gh pr ready'",
    'ls # gh pr ready 12',
    "cat > steps.md <<'END'\ngh pr ready 12\nEND",
    'gh pr view 12',
    'gh pr readying 12',
    'gh issue ready 12',
    'gh pr; ready 12',
    'ugh pr ready 12',
  ])('finds none in %j, which only looks like one', (line) => {
    expect(readyCalls(line)).toStrictEqual([]);
  });

  it('finds each call in a line, and leaves out the one that makes a draft', () => {
    expect(readyCalls('gh pr ready 12 && gh pr ready 13 --undo; gh pr ready 14')).toStrictEqual([
      { pullRequest: '12', repository: undefined, folders: [] },
      { pullRequest: '14', repository: undefined, folders: [] },
    ]);
  });
});
