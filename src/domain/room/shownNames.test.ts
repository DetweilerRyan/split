import { describe, expect, it } from 'vitest';

import { joiningAsAnother, numberJoining, shownNames, shownNumbers } from './shownNames';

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

describe('shownNumbers', () => {
  it('gives the number apart from the name, and none to the first with a name', () => {
    expect(shownNumbers(['Bob', 'Alice', 'bob', 'BOB'])).toStrictEqual([null, null, 2, 3]);
  });
});

describe('numberJoining', () => {
  const people = [{ name: 'Bob' }, { name: 'Alice' }, { name: 'bob' }];

  it('gives the number someone joining with a name would be shown with', () => {
    expect(numberJoining(people, 'BOB')).toBe(3);
  });

  it('gives none for a name nobody has', () => {
    expect(numberJoining(people, 'Carol')).toBeNull();
  });
});

describe('joiningAsAnother', () => {
  const bob = { name: 'Bob', number: null };
  const secondBob = { name: 'bob', number: 2 };
  const people = [bob, { name: 'Alice', number: null }, secondBob];

  it('joins with the name as typed, shown with the next number', () => {
    expect(joiningAsAnother(people, bob, ' BOB ')).toStrictEqual({ name: 'BOB', number: 3 });
  });

  it('joins with the name alone when the name typed has its number, shown with the next', () => {
    expect(joiningAsAnother(people, secondBob, 'Bob 2')).toStrictEqual({ name: 'bob', number: 3 });
  });
});
