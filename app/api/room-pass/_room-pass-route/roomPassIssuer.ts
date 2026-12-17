import type { RoomId } from '@/domain/room/roomId';
import { roomPassClaims } from '@/domain/room/roomPass';
import type { SessionUserId } from '@/domain/user/sessionUserId';
import { type Es256PrivateKey, signJwt } from '@/utils/signJwt';

/** What signing a pass takes from outside, which the route passes in. */
export type RoomPassIssuerDeps = {
  /** The key to sign with. Throws when the server has none, or a malformed one. */
  readonly key: () => Es256PrivateKey;
  /** The time, in milliseconds since 1970. */
  readonly now: () => number;
  readonly subtle: Pick<SubtleCrypto, 'importKey' | 'sign'>;
};

/** Issues room passes, as src/domain/room/roomPass.ts says. It reads the key for each. */
export function roomPassIssuer({ key, now, subtle }: RoomPassIssuerDeps) {
  return {
    issue: async (roomId: RoomId, userId: SessionUserId) =>
      signJwt(roomPassClaims(roomId, userId, now()), key(), subtle),
    // Signing calls no service, so only a missing or malformed key can fail it.
    isNotSetUp: () => true,
  };
}
