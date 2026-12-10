import { describe, expect, it } from 'vitest';
import { createRoomId, isUuidRoomId, parseRoomId, roomIdSchema } from './roomId';

const uuidRoomId = 'urn:split:room:3f2b1c4d-1111-4222-8333-444455556666';

/** A fake UUID source, giving `uuids` one per call, in turn. */
function uuidsInTurn(...uuids: readonly string[]) {
  let next = 0;
  return () => uuids[next++] ?? '';
}

describe('parseRoomId', () => {
  it('accepts a UUID room id', () => {
    expect(parseRoomId(uuidRoomId)).toBe(uuidRoomId);
  });

  it('accepts a UUID room id in upper case, as the old pattern did', () => {
    expect(
      parseRoomId(uuidRoomId.toUpperCase().replace('URN:SPLIT:ROOM:', 'urn:split:room:')),
    ).not.toBeNull();
  });

  it.each(['split-a', 'split-k3', 'split-k3x', 'split-k3x9'])(
    'accepts the generated legacy id %s',
    (legacy) => {
      expect(parseRoomId(legacy)).toBe(legacy);
    },
  );

  it.each([
    ['a hand-written legacy id', 'split-legacy'],
    ['an upper-case legacy id', 'split-K3X9'],
    ['a legacy prefix with nothing after it', 'split-'],
    ['an arbitrary string', 'room-1'],
    ['an empty string', ''],
    ['an encoded room segment', btoa(uuidRoomId).replace(/=+$/, '')],
    ['a storage key', `splitsmart-user-${uuidRoomId}`],
    ['a UUID room id with more after it', `${uuidRoomId}0`],
  ])('rejects %s', (_label, value) => {
    expect(parseRoomId(value)).toBeNull();
  });

  it('rejects values that are not strings', () => {
    expect(parseRoomId(null)).toBeNull();
    expect(parseRoomId(42)).toBeNull();
  });
});

describe('isUuidRoomId', () => {
  it('is true for a UUID room id and false for a legacy one', () => {
    expect(isUuidRoomId(roomIdSchema.parse(uuidRoomId))).toBe(true);
    expect(isUuidRoomId(roomIdSchema.parse('split-k3x9'))).toBe(false);
  });
});

describe('roomIdSchema', () => {
  it('throws on an invalid room id, naming the two accepted forms', () => {
    expect(() => roomIdSchema.parse('room-1')).toThrow(/urn:split:room:<uuid>.*split-/);
  });
});

describe('createRoomId', () => {
  it('makes a new room id from each UUID its source makes, each of which parses', () => {
    const randomUUID = uuidsInTurn(
      '3f2b1c4d-1111-4222-8333-444455556666',
      '9a8b7c6d-5555-4666-9777-888899990000',
    );

    const first = createRoomId(randomUUID);
    const second = createRoomId(randomUUID);

    expect([first, second]).toStrictEqual([
      'urn:split:room:3f2b1c4d-1111-4222-8333-444455556666',
      'urn:split:room:9a8b7c6d-5555-4666-9777-888899990000',
    ]);
    expect(parseRoomId(first)).toBe(first);
    expect(parseRoomId(second)).toBe(second);
  });

  it('refuses what is not a version 4 UUID', () => {
    expect(() => createRoomId(() => 'split-k3x9')).toThrow(
      'Room ids are urn:split:room:<uuid>, or split- and 1 to 4 base36 characters.',
    );
  });
});
