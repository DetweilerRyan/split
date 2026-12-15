import { describe, expect, it } from 'vitest';

import { participantNamed } from '@/sync/receiptStore.testing';

import { addAdvice, peopleNameRefusal, renameAdvice } from './peopleNames';

const bartholomew = participantNamed('Bartholomew Fitzgerald-Ramírez', 0);
const bob = participantNamed('Bob', 1);
const secondBob = participantNamed('Bob', 2, 2);
const anneMarie = participantNamed('Anne-Marie de la Cruz', 3);
const people = [bartholomew, bob, secondBob, anneMarie];

describe('peopleNameRefusal', () => {
  it.each([
    { name: '', action: 'save', why: "There's no name yet. Type a name to save it." },
    { name: '   ', action: 'add', why: "There's no name yet. Type a name to add them." },
    { name: '!!', action: 'save', why: 'A name needs a letter or a number. Add one to save it.' },
    { name: '!!', action: 'add', why: 'A name needs a letter or a number. Add one to add them.' },
  ] as const)('refuses $name when asked to $action it', ({ name, action, why }) => {
    expect(peopleNameRefusal(name, action)).toBe(why);
  });

  it('accepts a name with a letter', () => {
    expect(peopleNameRefusal('Bob M.', 'save')).toBeNull();
  });
});

describe('renameAdvice', () => {
  it('numbers someone added after the people who have the name', () => {
    expect(renameAdvice(people, anneMarie.id, ' Bob ')).toStrictEqual({
      kind: 'numbered',
      name: 'Bob',
      number: 3,
    });
  });

  it('names the other person who would be numbered when someone added before them takes the name', () => {
    expect(renameAdvice(people, bartholomew.id, 'Bob')).toStrictEqual({
      kind: 'another',
      name: 'Bob',
      other: { name: 'Bob', number: 2 },
    });
  });

  it.each([
    { typed: 'Bob M.', why: 'a name no one else has' },
    { typed: '!!', why: 'a name that names nobody' },
  ])('gives no advice for $why', ({ typed }) => {
    expect(renameAdvice(people, anneMarie.id, typed)).toBeNull();
  });

  it('gives no advice for someone no longer on the bill', () => {
    expect(renameAdvice([bob], anneMarie.id, 'Bob')).toBeNull();
  });

  it('gives no advice for someone renamed to the name they already have', () => {
    expect(renameAdvice(people, bob.id, 'Bob')).toBeNull();
  });
});

describe('addAdvice', () => {
  it('numbers someone added with a name already shown twice', () => {
    expect(addAdvice(people, 'Bob')).toStrictEqual({ kind: 'numbered', name: 'Bob', number: 3 });
  });

  it.each(['Chiara', '!!'])('gives no advice for %j', (typed) => {
    expect(addAdvice(people, typed)).toBeNull();
  });
});
