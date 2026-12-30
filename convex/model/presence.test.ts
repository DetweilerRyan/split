import { describe, expect, it } from 'vitest';

import { createParticipantId } from '@/domain/receipt/participantId';
import { createRoomId } from '@/domain/room/roomId';
import { createSessionUserId } from '@/domain/user/sessionUserId';

import { MOST_KEY, checkedHeartbeat } from './presence';

const roomId = createRoomId(() => crypto.randomUUID());
const person = createParticipantId(() => crypto.randomUUID());
const browser = createSessionUserId(() => crypto.randomUUID());
const said = { roomId, userId: person, interval: 10_000, key: 'a key' };

describe("a heartbeat's own values", () => {
  it.each([
    ['a person on the receipt', person],
    ["a browser whose person hasn't joined", browser],
  ])('are taken for %s', (_who, userId) => {
    expect(checkedHeartbeat({ ...said, userId })).toEqual({ ...said, userId });
  });

  it.each([
    ['a room id that is not one', { roomId: 'not a room' }, '"not a room"', 'roomId'],
    [
      'a room id in capitals',
      { roomId: roomId.toUpperCase() },
      `"${roomId.toUpperCase()}"`,
      'roomId',
    ],
  ])('are refused for %s, naming it', (_case, wrong, named, failed) => {
    expect(() => checkedHeartbeat({ ...said, ...wrong })).toThrow(
      new Error(
        `Could not count "${person}" as in room ${named} every "10000" ms, under a key of 5 characters. Not what the app sends: ${failed}.`,
      ),
    );
  });

  it.each([
    ['a made-up name', 'ana', '"ana"'],
    ["a room's id", roomId, `"${roomId}"`],
    ['nothing', '', '""'],
    // Anyone may call this with anything, so a long value is cut, and its length given.
    ['a very long one', 'x'.repeat(5000), `"${'x'.repeat(80)}…" (5000 characters)`],
  ])('are refused when who it is for is %s', (_case, userId, named) => {
    expect(() => checkedHeartbeat({ ...said, userId })).toThrow(
      new Error(
        `Could not count ${named} as in room "${roomId}" every "10000" ms, under a key of 5 characters. Not what the app sends: userId.`,
      ),
    );
  });

  // Any other interval is refused, NaN and Infinity among them: the component trusts the one it's
  // given, and one that isn't a finite number stops it taking quiet phones off every room's list.
  it.each([0, -10_000, 9999, 10_001, 60_000, Infinity, NaN])(
    'are refused every %d milliseconds, which the app never asks for',
    (interval) => {
      expect(() => checkedHeartbeat({ ...said, interval })).toThrow(
        new Error(
          `Could not count "${person}" as in room "${roomId}" every "${String(interval)}" ms, under a key of 5 characters. Not what the app sends: interval.`,
        ),
      );
    },
  );

  it("takes the component's key whatever it holds, up to the most it may be", () => {
    for (const key of ['', 'not JSON', '["a tab","a room"]', 'k'.repeat(MOST_KEY)]) {
      expect(checkedHeartbeat({ ...said, key }).key).toBe(key);
    }
  });

  it('refuses a key over that, giving its length and not the key', () => {
    expect(() => checkedHeartbeat({ ...said, key: 'k'.repeat(MOST_KEY + 1) })).toThrow(
      new Error(
        `Could not count "${person}" as in room "${roomId}" every "10000" ms, under a key of 1001 characters. Not what the app sends: key.`,
      ),
    );
  });

  it('names every part that is wrong', () => {
    const key = 'k'.repeat(2000);
    expect(() => checkedHeartbeat({ roomId: 'r', userId: 'u', interval: 1, key })).toThrow(
      new Error(
        'Could not count "u" as in room "r" every "1" ms, under a key of 2000 characters. Not what the app sends: roomId, userId, interval, key.',
      ),
    );
  });
});
