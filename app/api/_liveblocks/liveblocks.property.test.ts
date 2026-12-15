import { type Liveblocks, LiveblocksError } from '@liveblocks/node';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { createRoomId } from '@/domain/room/roomId';
import { createSessionUserId } from '@/domain/user/sessionUserId';

import {
  liveblocksRoomProvisioner,
  liveblocksRoomTokenIssuer,
  RoomServiceError,
  ServerNotSetUpError,
} from './liveblocks';

/** How long a call may take: longer than any refusal here, which answers at once. */
const CALL_TIMEOUT_MS = 8_000;

/** A refusal's status, with what Liveblocks says beside it, and which call hears it. */
const refusals = fc.record({
  status: fc.integer({ min: 400, max: 599 }),
  answer: fc.string(),
  seam: fc.constantFrom('create', 'write', 'delete', 'issue'),
});

/** What the seam rejects with when Liveblocks refuses its call with `status` and `answer`. */
async function rejection(
  seam: 'create' | 'write' | 'delete' | 'issue',
  status: number,
  answer: string,
): Promise<unknown> {
  // Liveblocks' client at the edge, refusing as liveblocks.service.test.ts checks it does.
  const thrown = await LiveblocksError.from(
    new Response(JSON.stringify({ message: answer }), { status }),
  );
  const client = {
    createRoom: () => Promise.reject(thrown),
    sendYjsBinaryUpdate: () => Promise.reject(thrown),
    deleteRoom: () => Promise.reject(thrown),
    prepareSession: () => ({
      allow: () => ({ authorize: () => Promise.resolve({ status, body: answer }) }),
    }),
  } as unknown as Liveblocks;
  const roomId = createRoomId(() => crypto.randomUUID());
  const provisioner = liveblocksRoomProvisioner(() => client, CALL_TIMEOUT_MS);
  const calls = {
    create: () => provisioner.create(roomId),
    write: () => provisioner.write(roomId, new Uint8Array()),
    delete: () => provisioner.delete(roomId),
    issue: () =>
      liveblocksRoomTokenIssuer(() => client, CALL_TIMEOUT_MS).issue(
        roomId,
        createSessionUserId(() => crypto.randomUUID()),
      ),
  };
  const call = calls[seam]();
  return call.then(
    () => 'answered',
    (caught: unknown) => caught,
  );
}

describe('the seams over a client that refuses', () => {
  it('keep the exact status, on a ServerNotSetUpError’s cause for 401 and 403, and on a RoomServiceError for any other', async () => {
    await fc.assert(
      fc.asyncProperty(refusals, async ({ status, answer, seam }) => {
        const error = await rejection(seam, status, answer);

        const keyRefused = status === 401 || status === 403;
        expect(error).toBeInstanceOf(keyRefused ? ServerNotSetUpError : RoomServiceError);
        const failure = keyRefused ? (error as Error).cause : error;
        expect(failure).toBeInstanceOf(RoomServiceError);
        expect(failure).toHaveProperty('status', status);
      }),
    );
  });
});
