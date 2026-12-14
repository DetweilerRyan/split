import { describe, expect, it } from 'vitest';
import { shownNames } from './shownNames';

describe('shownNames', () => {
  it('shows everyone by their name when nobody shares it', () => {
    expect(shownNames(['Alice', 'Bob', 'Carol'])).toStrictEqual(['Alice', 'Bob', 'Carol']);
  });

  it('shows everyone after the first with a name with the next number, as they typed it', () => {
    expect(shownNames(['Bob', 'Alice', 'bob', 'BOB'])).toStrictEqual([
      'Bob',
      'Alice',
      'bob 2',
      'BOB 3',
    ]);
  });

  it('counts names the same however they are written, as findParticipant does', () => {
    expect(shownNames(['Zoë', 'Zoë', ' ZOË '])).toStrictEqual(['Zoë', 'Zoë 2', ' ZOË  3']);
  });

  it('skips a number someone is already shown by, so nobody is shown alike', () => {
    expect(shownNames(['Bob', 'Bob 2', 'Bob'])).toStrictEqual(['Bob', 'Bob 2', 'Bob 3']);
  });

  it('drops the number once the name is no longer shared', () => {
    expect(shownNames(['Alice', 'Bob'])).toStrictEqual(['Alice', 'Bob']);
  });

  it('tells apart names with no letter or digit by their text', () => {
    expect(shownNames(['🙂', '🙂', '🎉'])).toStrictEqual(['🙂', '🙂 2', '🎉']);
  });
});
