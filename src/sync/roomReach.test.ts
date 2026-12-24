import { describe, expect, it } from 'vitest';

import type { Person, WhoIsHere } from '@/domain/receipt/roomSnapshot';

import { participantNamed } from './receiptStore.testing';
import { type Reach, othersOnline, sameWhoIsHere, whoIsHereWith } from './roomReach';

const ana = participantNamed('Ana', 0);
const bob = participantNamed('Bob', 1);
const anaHere: Person = { id: ana.id, name: 'Ana', participantId: ana.id };
const bobHere: Person = { id: bob.id, name: 'Bob', participantId: bob.id };

const connected: Reach = { connected: true, everConnected: true, lost: false };
const dropped: Reach = { connected: false, everConnected: true, lost: false };
const lost: Reach = { connected: false, everConnected: true, lost: true };
const neverReached: Reach = { connected: false, everConnected: false, lost: false };

describe('the other people online', () => {
  it('are those the server lists who are on the receipt, under the names it gives them', () => {
    expect(othersOnline([ana.id, bob.id], [ana, bob], null)).toEqual([anaHere, bobHere]);
  });

  it("come in the server's order, which is the order they arrived, not the receipt's", () => {
    expect(othersOnline([bob.id, ana.id], [ana, bob], null)).toEqual([bobHere, anaHere]);
  });

  it('leave out you', () => {
    expect(othersOnline([ana.id, bob.id], [ana, bob], ana.id)).toEqual([bobHere]);
  });

  it("leave out an id that isn't someone on the receipt, such as a phone that hasn't joined", () => {
    expect(othersOnline(['urn:split:user:session:x', bob.id], [ana, bob], null)).toEqual([bobHere]);
  });

  it('are nobody when the server lists nobody', () => {
    expect(othersOnline([], [ana, bob], null)).toEqual([]);
  });
});

describe("who's here", () => {
  it('is still opening until the phone first reaches the server, however long that takes', () => {
    expect(whoIsHereWith({ status: 'opening' }, neverReached, [])).toEqual({ status: 'opening' });
    expect(whoIsHereWith({ status: 'opening' }, { ...neverReached, lost: true }, [])).toEqual({
      status: 'opening',
    });
  });

  it('is the people the server lists, while the phone reaches it', () => {
    expect(whoIsHereWith({ status: 'opening' }, connected, [bobHere])).toEqual({
      status: 'online',
      here: [bobHere],
    });
  });

  it('keeps who was here a moment ago when the phone loses touch, whatever the list says', () => {
    const before: WhoIsHere = { status: 'online', here: [bobHere] };

    expect(whoIsHereWith(before, dropped, [])).toEqual({ status: 'reconnecting', here: [bobHere] });
  });

  it('keeps who was here when the phone has been out of touch long enough to be offline', () => {
    const before: WhoIsHere = { status: 'reconnecting', here: [bobHere] };

    expect(whoIsHereWith(before, lost, [anaHere])).toEqual({
      status: 'offline',
      wereHere: [bobHere],
    });
  });

  it('stays as it was while offline', () => {
    const before: WhoIsHere = { status: 'offline', wereHere: [bobHere] };

    expect(whoIsHereWith(before, lost, [])).toBe(before);
  });

  it('follows the list again once the phone is back', () => {
    const before: WhoIsHere = { status: 'offline', wereHere: [bobHere] };

    expect(whoIsHereWith(before, connected, [anaHere])).toEqual({
      status: 'online',
      here: [anaHere],
    });
  });
});

describe("two accounts of who's here", () => {
  it.each<readonly [string, WhoIsHere, WhoIsHere, boolean]>([
    [
      'the same people online',
      { status: 'online', here: [bobHere] },
      { status: 'online', here: [bobHere] },
      true,
    ],
    [
      'another status',
      { status: 'online', here: [bobHere] },
      { status: 'reconnecting', here: [bobHere] },
      false,
    ],
    [
      'another person',
      { status: 'online', here: [bobHere] },
      { status: 'online', here: [anaHere] },
      false,
    ],
    [
      'another person of the same name',
      { status: 'online', here: [bobHere] },
      { status: 'online', here: [{ ...bobHere, id: ana.id, participantId: ana.id }] },
      false,
    ],
    [
      'one person fewer',
      { status: 'online', here: [bobHere, anaHere] },
      { status: 'online', here: [bobHere] },
      false,
    ],
    [
      'one person more',
      { status: 'online', here: [bobHere] },
      { status: 'online', here: [bobHere, anaHere] },
      false,
    ],
    [
      'a new name',
      { status: 'online', here: [bobHere] },
      { status: 'online', here: [{ ...bobHere, name: 'Rob' }] },
      false,
    ],
    ['both opening', { status: 'opening' }, { status: 'opening' }, true],
  ])('with %s: the same is %s', (_what, a, b, same) => {
    expect(sameWhoIsHere(a, b)).toBe(same);
  });
});
