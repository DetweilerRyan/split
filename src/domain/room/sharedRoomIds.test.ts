import { describe, expect, it } from 'vitest';

import { parseParticipantId } from '@/domain/receipt/roomSnapshot';
import { emptyCopy } from '@/utils/shared-document/sharedDocument';

import { editRoom, showRoom } from './sharedRoom';
import { sharedRoomIds } from './sharedRoomIds';

/** Ids from bytes that count up, so each id differs from the last. */
function countingIds() {
  let next = 0;
  return sharedRoomIds((count) => Uint8Array.from({ length: count }, () => (next += 1) % 256));
}

describe('sharedRoomIds', () => {
  it('makes 12-character ids a room takes for a phone and a person', () => {
    const ids = countingIds();
    const person = ids.person();
    const copy = editRoom(emptyCopy(), ids.phone(), { kind: 'addPerson', person, name: 'Ana' })!;

    expect(showRoom(copy).participants.map(({ id }) => id)).toStrictEqual([person]);
    expect(parseParticipantId(person)).toBe(person);
    expect([ids.phone(), person, ids.item()].map((id) => id.length)).toStrictEqual([12, 12, 12]);
  });

  it('makes a new one each time', () => {
    const ids = countingIds();
    const made = [ids.phone(), ids.phone(), ids.person(), ids.person(), ids.item(), ids.item()];

    expect(new Set(made).size).toBe(6);
  });
});
