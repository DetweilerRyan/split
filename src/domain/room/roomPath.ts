import { type RoomId, roomIdFromUuid, roomUuid } from './roomId';

// A room's URL is `/r/<segment>`, where the segment is the 16 bytes of the room id's UUID,
// base64url-encoded without padding: 22 characters. The owner chose it on #407, for a link short
// enough to copy whole. btoa and atob are the language's own encoding functions, in browsers and
// Node alike: they have no effect and no hidden input, so the domain may call them.

/** A segment's form: 22 base64url characters, the last carrying the final 2 bits and 4 zero bits. */
const segmentPattern = /^[\w-]{21}[AQgw]$/;

/** The room's URL segment: its UUID's bytes, base64url-encoded. */
export function encodeRoomId(roomId: RoomId): string {
  const hex = roomUuid(roomId).replaceAll('-', '');
  const bytes = String.fromCharCode(
    ...Array.from({ length: 16 }, (_, i) => Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16)),
  );
  return btoa(bytes).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

/**
 * The room id a URL segment carries, or `null` when it carries none: any segment `encodeRoomId`
 * doesn't make, such as one with a character changed that no longer gives a version 4 UUID, one
 * cut short, or a link in a form the app made before.
 */
export function decodeRoomSegment(segment: string): RoomId | null {
  if (!segmentPattern.test(segment)) return null;
  const bytes = atob(`${segment.replaceAll('-', '+').replaceAll('_', '/')}==`);
  const hex = Array.from(bytes, (char) => char.charCodeAt(0).toString(16).padStart(2, '0')).join(
    '',
  );
  return roomIdFromUuid(
    `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`,
  );
}

export function roomPath(roomId: RoomId): string {
  return `/r/${encodeRoomId(roomId)}`;
}

/**
 * The room id a route's `room` parameter names, as `decodeRoomSegment` reads it; `null` for none.
 * Next gives a parameter as a list for a catch-all segment, and leaves it out on a route without
 * one, so anything but one string names no room.
 */
export function decodeRoomParam(param: unknown): RoomId | null {
  return typeof param === 'string' ? decodeRoomSegment(param) : null;
}

export function parseRoomPath(pathname: string): RoomId | null {
  const segment = /^\/r\/([^/]+)\/?$/.exec(pathname)?.[1];
  return segment === undefined ? null : decodeRoomSegment(segment);
}
