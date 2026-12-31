// Which pull requests a shell command line marks ready with `gh pr ready`, read from its text.
// README.md beside this file says what the gate does with them.
// Node runs this as TypeScript by stripping the types, so use only syntax that erases: no enums,
// namespaces or parameter properties.

import { basename } from 'node:path';

/**
 * One piece of a command line, tried in this order at each position: a blank or a continued line,
 * a line's end, an operator that ends a command, a redirection with any file descriptor before it,
 * a quoted run, an escaped character, a plain run, and any other character, such as an unclosed
 * quote.
 */
const PIECE =
  /([ \t\r]+|\\\n)|(\n)|([;&|()`])|(\d*(?:<<<|<<-?|[<>]+)&?)|'([^']*)'|"((?:[^"\\]|\\[\s\S])*)"|\\([\s\S])|([^\s;&|()`<>'"\\]+)|([\s\S])/y;

/** What a double-quoted `text` holds: a backslash escapes only these four, and continues a line. */
function unescaped(text: string): string {
  return text.replaceAll(/\\([$`"\\])|\\\n/g, '$1');
}

/** What the next word of a command is: one of its words, a redirection's file, or a here-document's last line. */
type Next = 'word' | 'file' | 'delimiter';

/**
 * Where the here-document that `delimiter` ends stops in `line`, starting from `from`: past its
 * last line, which may be indented with tabs, as `<<-` allows.
 */
function hereDocumentEnd(line: string, from: number, delimiter: string): number {
  let start = from;
  while (start < line.length) {
    const end = line.indexOf('\n', start);
    const stop = end === -1 ? line.length : end;
    if (line.slice(start, stop).replace(/^\t+/, '') === delimiter)
      return Math.min(stop + 1, line.length);
    start = stop + 1;
  }
  return line.length;
}

/**
 * A simple command: its words with their quotes removed, and the subshells it runs inside, the
 * outermost first, each a number of its own. Parentheses, `$(…)` and backticks each open one.
 */
type Command = { readonly words: readonly string[]; readonly shells: readonly number[] };

/**
 * The simple commands of a shell command line. A command ends at a line's end and at `;`, `&`, `|`,
 * a parenthesis or a backtick, so each side of `&&` and each command in `$(…)` is one. A comment, a
 * redirection and a here-document's text are left out. It reads the text as written: it expands no
 * variable, and doesn't look inside a quoted string, as the one `bash -c` is given.
 */
function commandsIn(line: string): readonly Command[] {
  const commands: Command[] = [];
  const shells: number[] = [];
  const ticked = new Set<number>();
  let opened = 0;
  const delimiters: string[] = [];
  let words: string[] = [];
  let word: string | undefined;
  let next: Next = 'word';
  const piece = new RegExp(PIECE);

  function endWord() {
    if (word === undefined) return;
    switch (next) {
      case 'word':
        words.push(word);
        break;
      case 'delimiter':
        delimiters.push(word);
        break;
      case 'file':
        break;
      default: {
        const unhandled: never = next;
        throw new Error(`Unhandled kind of word "${String(unhandled)}".`);
      }
    }
    next = 'word';
    word = undefined;
  }
  function endCommand() {
    endWord();
    if (words.length > 0) commands.push({ words, shells: [...shells] });
    words = [];
    next = 'word';
  }
  /** Ends a command at `operator`, and enters or leaves a subshell where it opens or closes one. */
  function operate(operator: string) {
    endCommand();
    const inner = shells.at(-1);
    const closesTicks = operator === '`' && inner !== undefined && ticked.has(inner);
    if (operator === ')' || closesTicks) shells.pop();
    else if (operator === '(' || operator === '`') {
      opened += 1;
      shells.push(opened);
      if (operator === '`') ticked.add(opened);
    }
  }
  function endLine() {
    endCommand();
    for (const delimiter of delimiters.splice(0)) {
      piece.lastIndex = hereDocumentEnd(line, piece.lastIndex, delimiter);
    }
  }
  function redirect(operator: string) {
    endWord();
    next = /^\d*<<-?&?$/.test(operator) ? 'delimiter' : 'file';
  }
  function plain(text: string) {
    // A `#` that starts a word starts a comment, which runs to the line's end.
    if (word === undefined && text.startsWith('#')) {
      const end = line.indexOf('\n', piece.lastIndex);
      piece.lastIndex = end === -1 ? line.length : end;
    } else word = (word ?? '') + text;
  }

  for (let match = piece.exec(line); match !== null; match = piece.exec(line)) {
    const [, blank, newline, operator, redirection, single, double, escaped] = match;
    if (blank !== undefined) endWord();
    else if (newline !== undefined) endLine();
    else if (operator !== undefined) operate(operator);
    else if (redirection !== undefined) redirect(redirection);
    else if (single !== undefined) word = (word ?? '') + single;
    else if (double !== undefined) word = (word ?? '') + unescaped(double);
    else if (escaped !== undefined) word = (word ?? '') + escaped;
    else plain(match[0]);
  }
  endLine();
  return commands;
}

/** The simple commands of a shell command line, each as its words with their quotes removed. */
export function simpleCommands(line: string): readonly (readonly string[])[] {
  return commandsIn(line).map(({ words }) => words);
}

/**
 * A `gh pr ready` that marks a pull request ready: what it was given to name the pull request and
 * the repository, if anything, and each folder a `cd` earlier in the line moved it to, in order.
 */
export type ReadyCall = {
  readonly pullRequest: string | undefined;
  readonly repository: string | undefined;
  readonly folders: readonly string[];
};

/** Where `gh pr ready` starts in a command's `words`, wherever it comes, as after `timeout 60`; or -1. */
function readyAt(words: readonly string[]): number {
  return words.findIndex(
    (word, at) => basename(word) === 'gh' && words[at + 1] === 'pr' && words[at + 2] === 'ready',
  );
}

/** The `ReadyCall` for what follows `gh pr ready`, or nothing when `--undo` makes it a draft instead. */
function readyCall(given: readonly string[], folders: readonly string[]): ReadyCall | undefined {
  if (given.includes('--undo') || given.includes('--undo=true')) return undefined;
  const flag = given.findIndex((word) => word === '-R' || word === '--repo');
  const joined =
    given.find((word) => word.startsWith('--repo='))?.slice('--repo='.length) ??
    given.find((word) => /^-R./.test(word))?.slice('-R'.length);
  const named = given.filter(
    (word, at) => !word.startsWith('-') && (flag === -1 || at !== flag + 1),
  );
  return {
    pullRequest: named[0],
    repository: flag === -1 ? joined : given[flag + 1],
    folders,
  };
}

/**
 * Each `gh pr ready` in a shell command line that marks a pull request ready, in order. One with
 * `--undo` isn't among them, nor are the words in a string or a comment. A `cd` inside a subshell
 * moves only the calls inside it.
 */
export function readyCalls(line: string): readonly ReadyCall[] {
  const calls: ReadyCall[] = [];
  const moves: { folder: string; shells: readonly number[] }[] = [];
  for (const { words, shells } of commandsIn(line)) {
    if (words[0] === 'cd') moves.push({ folder: words[1] ?? '~', shells });
    const at = readyAt(words);
    const folders = moves
      .filter((move) => move.shells.every((shell, depth) => shells[depth] === shell))
      .map(({ folder }) => folder);
    const call = at === -1 ? undefined : readyCall(words.slice(at + 3), folders);
    if (call !== undefined) calls.push(call);
  }
  return calls;
}
