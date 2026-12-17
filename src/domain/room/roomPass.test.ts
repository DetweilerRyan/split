import { describe, expect, it } from 'vitest';

import { sessionUserIdSchema } from '@/domain/user/sessionUserId';

import { roomIdSchema } from './roomId';
import { opensRoom, roomPassClaims } from './roomPass';

const roomId = roomIdSchema.parse('urn:split:room:3f2b1c4d-1111-4222-8333-444455556666');
const userId = sessionUserIdSchema.parse(
  'urn:split:user:session:9a8b7c6d-5555-4666-9777-888899990000',
);

describe('roomPassClaims', () => {
  it('names the room and the device, and lasts an hour, in whole seconds', () => {
    expect(roomPassClaims(roomId, userId, 1_800_000_000_999)).toMatchObject({
      sub: userId,
      room: roomId,
      iat: 1_800_000_000,
      exp: 1_800_003_600,
    });
  });
});

describe('opensRoom', () => {
  it('opens the room the pass names', () => {
    expect(opensRoom(roomPassClaims(roomId, userId, 0), roomId)).toBe(true);
  });

  it.each([
    ['no pass', null],
    ['a pass that names no room', {}],
    ['a pass for another room', { room: `${roomId}0` }],
    ['a pass whose room is not text', { room: [roomId] }],
  ])('opens nothing with %s', (_what, pass) => {
    expect(opensRoom(pass, roomId)).toBe(false);
  });
});
