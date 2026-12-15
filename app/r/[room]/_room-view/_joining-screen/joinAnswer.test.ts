import { describe, expect, it } from 'vitest';

import { participantNamed } from '@/sync/receiptStore.testing';

import { joinAnswer } from './joinAnswer';

const alice = participantNamed('Alice', 0);
const bob = participantNamed('Bob', 1);

describe('joinAnswer', () => {
  it.each([
    ['blank', '   ', "There's no name yet. Type your name to join."],
    ['without a letter or number', '!!', 'A name needs a letter or a number. Add one to join.'],
  ])('refuses a name %s, saying why', (_, name, why) => {
    expect(joinAnswer(name, [alice, bob])).toEqual({ kind: 'refused', why });
  });

  it.each([
    ['as written', 'Bob'],
    ['in another case, with spaces round it', '  bOB '],
  ])('asks whether you are the person on the receipt with a name typed %s', (_, name) => {
    expect(joinAnswer(name, [alice, bob])).toEqual({ kind: 'isThatYou', person: bob });
  });

  it('joins with a name nobody on the receipt has, as typed', () => {
    expect(joinAnswer('Bob M.', [alice, bob])).toEqual({ kind: 'newName', name: 'Bob M.' });
  });

  it('joins with any name when nobody is on the receipt yet', () => {
    expect(joinAnswer('Bob', [])).toEqual({ kind: 'newName', name: 'Bob' });
  });
});
