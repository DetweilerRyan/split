import { describe, expect, it } from 'vitest';

import { roomIdSchema } from '@/domain/room/roomId';
import { sessionUserIdSchema } from '@/domain/user/sessionUserId';
import { roomPassKey } from '@/env';

import { newRoomPassKeys } from '../../../../scripts/room-pass-keys';
import { roomPassIssuer } from './roomPassIssuer';

const room = roomIdSchema.parse('urn:split:room:3f2b1c4d-1111-4222-8333-444455556666');
const userId = sessionUserIdSchema.parse(
  'urn:split:user:session:9a8b7c6d-5555-4666-9777-888899990000',
);

function issuerWith(privateKey: string) {
  return roomPassIssuer({
    key: () => roomPassKey({ ROOM_PASS_PRIVATE_KEY: privateKey }),
    now: () => 1_800_000_000_000,
    subtle: crypto.subtle,
  });
}

describe('roomPassIssuer', () => {
  it('issues a pass for the room and device named, from now', async () => {
    const pass = await issuerWith(newRoomPassKeys().privateKey).issue(room, userId);

    const claims: unknown = JSON.parse(
      Buffer.from(pass.split('.')[1] ?? '', 'base64url').toString(),
    );
    expect(claims).toMatchObject({ room, sub: userId, iat: 1_800_000_000 });
  });

  it("says the server isn't set up when it has no key to sign with", async () => {
    const issuer = issuerWith('');
    const error: unknown = await issuer.issue(room, userId).catch((reason: unknown) => reason);

    expect(String(error)).toContain('ROOM_PASS_PRIVATE_KEY');
    expect(issuer.isNotSetUp()).toBe(true);
  });
});
