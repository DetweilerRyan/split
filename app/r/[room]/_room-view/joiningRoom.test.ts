import { describe, expect, it } from 'vitest';

import { participantNamed, roomSnapshotOf } from '@/sync/receiptStore.testing';

import { type JoiningSnapshot, joiningRoom } from './joiningRoom';

const alice = participantNamed('Alice', 0);
const bob = participantNamed('Bob', 1);

/** A room for Alice and Bob, of which the phone holds `copy`, its connection as `whoIsHere` says. */
function room(
  whoIsHere: JoiningSnapshot['whoIsHere'],
  copy: JoiningSnapshot['copy'] = 'current',
): JoiningSnapshot {
  const snapshot = roomSnapshotOf({
    meta: { title: 'Trattoria Luigi', mealType: 'Late dinner' },
    participants: [alice, bob],
    copy,
  });
  return { ...snapshot, whoIsHere };
}

const receipt = { title: 'Trattoria Luigi', mealType: 'Late dinner' };

describe('joiningRoom', () => {
  it.each([
    { status: 'opening' },
    { status: 'online', here: [] },
    { status: 'offline', wereHere: [] },
  ] as const)('is opening while the phone holds no copy of the receipt, when %j', (whoIsHere) => {
    expect(joiningRoom(room(whoIsHere, 'none'))).toEqual({ status: 'opening' });
  });

  it('is connecting, from the copy this phone saved, while the connection opens', () => {
    expect(joiningRoom(room({ status: 'opening' }, 'saved'))).toMatchObject({
      status: 'connecting',
      receipt,
      people: [alice, bob],
    });
  });

  it('online, marks the people on the receipt someone is using now, leaving out guests', () => {
    const here = [
      { id: '7', name: 'Alice', participantId: alice.id },
      { id: '8', name: 'Guest' },
    ];
    expect(joiningRoom(room({ status: 'online', here }, 'saved'))).toMatchObject({
      status: 'online',
      receipt,
      people: [alice, bob],
      hereNow: [alice.id],
    });
  });

  it('reconnecting, marks the people who were here a moment ago', () => {
    const here = [{ id: '7', name: 'Bob', participantId: bob.id }];
    expect(joiningRoom(room({ status: 'reconnecting', here }))).toMatchObject({
      status: 'reconnecting',
      people: [alice, bob],
      hereAMomentAgo: [bob.id],
    });
  });

  it('offline, shows the copy it holds with nobody marked', () => {
    const wereHere = [{ id: '7', name: 'Alice', participantId: alice.id }];
    const shown = joiningRoom(room({ status: 'offline', wereHere }));
    expect(shown).toMatchObject({ status: 'offline', receipt, people: [alice, bob] });
    expect(shown).not.toHaveProperty('hereNow');
    expect(shown).not.toHaveProperty('hereAMomentAgo');
  });
});
