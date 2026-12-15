import { describe, expect, it } from 'vitest';

import { createRoomId, parseRoomId, roomIdFromUuid, roomIdSchema, roomUuid } from './roomId';

const uuid = '3f2b1c4d-1111-4222-8333-444455556666';
const uuidRoomId = `urn:split:room:${uuid}`;

/** A fake UUID source, giving `uuids` one per call, in turn. */
function uuidsInTurn(...uuids: readonly string[]) {
  let next = 0;
  return () => uuids[next++] ?? '';
}

describe('parseRoomId', () => {
  it('accepts a UUID room id', () => {
    expect(parseRoomId(uuidRoomId)).toBe(uuidRoomId);
  });

  it.each([
    ['a room id made before UUIDs', 'split-k3x9'],
    ['a UUID room id in upper case', uuidRoomId.toUpperCase()],
    ['a UUID room id with its UUID in upper case', `urn:split:room:${uuid.toUpperCase()}`],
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

describe('roomUuid and roomIdFromUuid', () => {
  it('take the UUID out of a room id, and make the room id back from it', () => {
    const roomId = roomIdSchema.parse(uuidRoomId);
    expect(roomUuid(roomId)).toBe(uuid);
    expect(roomIdFromUuid(uuid)).toBe(roomId);
  });

  it('make no room id from what is not a version 4 UUID in lower case', () => {
    expect(roomIdFromUuid(uuid.toUpperCase())).toBeNull();
    expect(roomIdFromUuid('3f2b1c4d-1111-1222-8333-444455556666')).toBeNull();
    expect(roomIdFromUuid('')).toBeNull();
  });
});

describe('roomIdSchema', () => {
  it('throws on an invalid room id, naming the form it takes', () => {
    expect(() => roomIdSchema.parse('room-1')).toThrow(
      'Room ids are urn:split:room:<uuid>, a version 4 UUID in lower case.',
    );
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
      'Room ids are urn:split:room:<uuid>, a version 4 UUID in lower case.',
    );
  });
});
