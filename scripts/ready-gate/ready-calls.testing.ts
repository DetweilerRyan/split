// What the tests of ready-calls.ts share: words with the shell text that writes them, quoted any
// way the shell reads back as the same word.

import fc from 'fast-check';

/** How a run of a word's characters is written: in quotes, each behind a backslash, or as it is. */
type Style = 'single' | 'double' | 'escaped' | 'plain';
const styles = fc.constantFrom<Style>('single', 'double', 'escaped', 'plain');

/** `wanted`, or double quotes where `wanted` can't hold `character`. */
function styleFor(character: string, wanted: Style): Style {
  if (wanted === 'single' && character === "'") return 'double';
  if (wanted === 'escaped' && character === '\n') return 'double';
  if (wanted === 'plain' && !/^[\w./=:@%+,-]$/.test(character)) return 'double';
  return wanted;
}

function inStyle(text: string, style: Style): string {
  switch (style) {
    case 'single':
      return `'${text}'`;
    case 'double':
      return `"${text.replaceAll(/[$`"\\]/g, String.raw`\$&`)}"`;
    case 'escaped':
      return text.replaceAll(/[\s\S]/g, String.raw`\$&`);
    case 'plain':
      return text;
    default: {
      const unhandled: never = style;
      return unhandled;
    }
  }
}

/** `value` as a shell writes one word, each run of its characters in the style wanted for it. */
function written(value: string, wanted: readonly Style[]): string {
  const runs: { style: Style; text: string }[] = [];
  for (const [at, character] of value.split('').entries()) {
    const style = styleFor(character, wanted[at] ?? 'double');
    const last = runs.at(-1);
    if (last?.style === style) last.text += character;
    else runs.push({ style, text: character });
  }
  return value === '' ? "''" : runs.map(({ style, text }) => inStyle(text, style)).join('');
}

/** A word with the text that writes it. */
export type Word = { readonly value: string; readonly text: string };

/** Each of `values` as a word, written in every mix of quoting. */
export function wordOf(values: fc.Arbitrary<string>): fc.Arbitrary<Word> {
  return values.chain((value) =>
    fc
      .array(styles, { minLength: value.length, maxLength: value.length })
      .map((wanted) => ({ value, text: written(value, wanted) })),
  );
}

/** Characters a shell treats specially, among plain ones with no `c` or `g`: nothing made of them is a `cd` or a `gh`. */
export const CHARACTERS = [
  'a',
  'b',
  'e',
  '0',
  '7',
  '-',
  '.',
  '/',
  '=',
  '~',
  '*',
  '!',
  '{',
  '}',
  ' ',
  '\t',
  '\n',
  ';',
  '&',
  '|',
  '(',
  ')',
  '<',
  '>',
  '#',
  '$',
  '"',
  "'",
  '\\',
  '`',
] as const;
