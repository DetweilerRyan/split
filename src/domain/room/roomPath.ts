import { z } from 'zod';
import { type RoomId, isUuidRoomId, parseRoomId } from './roomId';

// A room's URL: `/r/<segment>`, where the segment is the room id, base64url-encoded when it's a
// UUID id. btoa and atob are the language's own encoding functions, in browsers and Node alike:
// they have no effect and no hidden input, so the domain may call them.

/** The room's URL segment: a UUID id base64url-encoded, a legacy id as it is. */
export function encodeRoomId(roomId: RoomId): string {
  if (!isUuidRoomId(roomId)) return roomId;
  return btoa(roomId).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/**
 * The room id in a room URL's segment, once percent-decoded: base64url-encoded for a UUID id, or
 * as it is; `null` when it holds none. `atob` throws on a segment that isn't base64, which
 * `decodeRoomSegment`, its only caller, reads as no room.
 */
function decodeRoomId(segment: string): RoomId | null {
  if (segment === '') return null;
  const direct = parseRoomId(segment);
  if (direct !== null) return direct;
  const encoded = segment.replace(/-/g, '+').replace(/_/g, '/');
  const padded = encoded.padEnd(Math.ceil(encoded.length / 4) * 4, '=');
  const decoded = parseRoomId(atob(padded));
  return decoded !== null && isUuidRoomId(decoded) ? decoded : null;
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

/**
 * A route's `room` parameter as text. Next gives a parameter as a list for a catch-all segment, and
 * leaves it out on a route without one, so anything but one string reads as `''`, which names no
 * room.
 */
const roomParamSchema = z.string().catch('');

/** The room id a route's `room` parameter names, as `decodeRoomSegment` reads it; `null` for none. */
export function decodeRoomParam(param: unknown): RoomId | null {
  return decodeRoomSegment(roomParamSchema.parse(param));
}

export function parseRoomPath(pathname: string): RoomId | null {
  const segment = /^\/r\/([^/]+)\/?$/.exec(pathname)?.[1];
  return segment === undefined ? null : decodeRoomSegment(segment);
}
