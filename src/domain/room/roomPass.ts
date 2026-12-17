import type { SessionUserId } from '@/domain/user/sessionUserId';

import type { RoomId } from './roomId';

// A room pass: a signed token that lets a phone read and write one room on Convex for an hour. The
// app's server signs it, and convex/ checks it, so both read what it says from here. It proves the
// phone asked our server, not who holds the phone.

/** Who signs room passes, as a pass's `iss` and convex/auth.config.ts name it. */
export const ROOM_PASS_ISSUER = 'https://splitsmart.invalid/room-pass';

/** What room passes are for, as a pass's `aud` and convex/auth.config.ts name it. */
export const ROOM_PASS_AUDIENCE = 'splitsmart-rooms';

/**
 * How long a pass lasts. A phone asks for another before it ends. TRIAL ONLY: a minute, not an hour,
 * so a phone can sleep past it quickly. Never merge this.
 */
const LIFETIME_SECONDS = 60;

/** What a pass for `userId` to open `roomId` says, made at `now`, in milliseconds since 1970. */
export function roomPassClaims(roomId: RoomId, userId: SessionUserId, now: number) {
  const iat = Math.floor(now / 1000);
  return {
    iss: ROOM_PASS_ISSUER,
    aud: ROOM_PASS_AUDIENCE,
    sub: userId,
    room: roomId,
    iat,
    exp: iat + LIFETIME_SECONDS,
  };
}

/** Whether a checked pass, as the claims it makes, opens `roomId`. Null is no pass. */
export function opensRoom(pass: Readonly<Record<string, unknown>> | null, roomId: string): boolean {
  return pass?.room === roomId;
}
