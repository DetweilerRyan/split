import { type RoomId, isUuidRoomId, parseRoomId } from './roomId';

// A room's URL: `/r/<segment>`, where the segment is the room id, base64url-encoded when it's a
// UUID id. btoa and atob are the language's own encoding functions, in browsers and Node alike:
// they have no effect and no hidden input, so the domain may call them.

/** The room's URL segment: a UUID id base64url-encoded, a legacy id as it is. */
export function encodeRoomId(roomId: RoomId): string {
  if (!isUuidRoomId(roomId)) return roomId;
  return btoa(roomId).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** The room id in a URL segment or hash value, encoded or not; `null` when it holds none. */
export function decodeRoomId(value: string | null): RoomId | null {
  if (value === null || value === '') return null;
  const direct = parseRoomId(value);
  if (direct !== null) return direct;
  try {
    const encoded = value.replace(/-/g, '+').replace(/_/g, '/');
    const padded = encoded.padEnd(Math.ceil(encoded.length / 4) * 4, '=');
    const decoded = parseRoomId(atob(padded));
    return decoded !== null && isUuidRoomId(decoded) ? decoded : null;
  } catch {
    return null;
  }
}

export function roomPath(roomId: RoomId): string {
  return `/r/${encodeRoomId(roomId)}`;
}

export function decodeRoomSegment(segment: string): RoomId | null {
  try {
    return decodeRoomId(decodeURIComponent(segment));
  } catch {
    return null;
  }
}

export function parseRoomPath(pathname: string): RoomId | null {
  const segment = /^\/r\/([^/]+)\/?$/.exec(pathname)?.[1];
  return segment === undefined ? null : decodeRoomSegment(segment);
}
