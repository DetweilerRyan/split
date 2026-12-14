import { describe, expect, it } from 'vitest';
import { participantNamed, roomSnapshotOf } from '@/sync/receiptStore.testing';
import { type JoiningSnapshot, joiningRoom } from './joiningRoom';

const alice = participantNamed('Alice', 0);
const bob = participantNamed('Bob', 1);

/** A room for Alice and Bob with one item, its connection as `whoIsHere` says. */
function room(whoIsHere: JoiningSnapshot['whoIsHere'], arrived = true): JoiningSnapshot {
  const snapshot = roomSnapshotOf({
    meta: { title: 'Trattoria Luigi', mealType: 'Late dinner' },
    participants: arrived ? [alice, bob] : [],
    items: arrived ? [{ name: 'Burger', eur: 12, claimedBy: [] }] : [],
  });
  return { ...snapshot, whoIsHere };
}

const receipt = { title: 'Trattoria Luigi', mealType: 'Late dinner' };

describe('joiningRoom', () => {
  it('is opening while the connection is', () => {
    expect(joiningRoom(room({ status: 'opening' }))).toEqual({ status: 'opening' });
  });

  it('is opening while nothing of the receipt has arrived, though online', () => {
    expect(joiningRoom(room({ status: 'online', here: [] }, false))).toEqual({
      status: 'opening',
    });
  });

  it('online, marks the people on the receipt someone is using now, leaving out guests', () => {
    const here = [
      { id: '7', name: 'Alice', participantId: alice.id },
      { id: '8', name: 'Guest' },
    ];
    expect(joiningRoom(room({ status: 'online', here }))).toMatchObject({
      status: 'online',
      receipt,
      people: [alice, bob],
      hereNow: [alice.id],
    });
  });

  it('reconnecting, marks the people who were here a moment ago', () => {
    const here = [{ id: '7', name: 'Bob', participantId: bob.id }];
    expect(joiningRoom(room({ status: 'reconnecting', here }))).toMatchObject({
      status: 'online',
      hereNow: [bob.id],
    });
  });

  it('offline, shows the saved copy with nobody marked', () => {
    const wereHere = [{ id: '7', name: 'Alice', participantId: alice.id }];
    const shown = joiningRoom(room({ status: 'offline', wereHere }));
    expect(shown).toMatchObject({ status: 'offline', receipt, people: [alice, bob] });
    expect(shown).not.toHaveProperty('hereNow');
  });
});
