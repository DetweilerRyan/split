import { z } from 'zod';

// A room id is `urn:split:room:<uuid>`, made by createRoomId from a version 4 UUID, its hex digits
// in lower case as `crypto.randomUUID` makes them. Any other string is rejected: the owner dropped
// every older form, on #407. Lower case alone keeps one id to each UUID, so a room's link, which
// carries the UUID's bytes (roomPath.ts), names one id.
const roomIdPattern =
  /^urn:split:room:[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

const ROOM_ID_PREFIX = 'urn:split:room:';

export const roomIdSchema = z
  .string()
  .regex(roomIdPattern, {
    message: 'Room ids are urn:split:room:<uuid>, a version 4 UUID in lower case.',
  })
  .brand<'RoomId'>();

/**
 * A room id that has been checked. Only parsing produces one, so a plain string, the URL's
 * encoded room segment, or a key built from an id can't be passed where a room id is meant.
 */
export type RoomId = z.infer<typeof roomIdSchema>;

/** The room id in `value`, or `null` when it isn't one. */
export function parseRoomId(value: unknown): RoomId | null {
  const result = roomIdSchema.safeParse(value);
  return result.success ? result.data : null;
}

/** The UUID a room id is made from, without its `urn:split:room:` prefix. */
export function roomUuid(roomId: RoomId): string {
  return roomId.slice(ROOM_ID_PREFIX.length);
}

/** The room id made from `uuid`, or `null` when it isn't a version 4 UUID in lower case. */
export function roomIdFromUuid(uuid: string): RoomId | null {
  return parseRoomId(`${ROOM_ID_PREFIX}${uuid}`);
}

/**
 * A new room id, from the version 4 UUID `randomUUID` makes, such as `() => crypto.randomUUID()`
 * in the shell. Throws when it makes anything else.
 */
export function createRoomId(randomUUID: () => string): RoomId {
  return roomIdSchema.parse(`${ROOM_ID_PREFIX}${randomUUID()}`);
}
