/// <reference types="vite/client" />
import { convexTest } from 'convex-test';

import type { RoomId } from '@/domain/room/roomId';
import { roomPassClaims } from '@/domain/room/roomPass';
import { type SessionUserId, createSessionUserId } from '@/domain/user/sessionUserId';

import { hereFunctions } from './here';
import schema from './schema';

// convex-test's mock of Convex's backend, holding this folder's functions and tables, for their
// unit tests. convex/README.md says how to test a function with it.

/** When a backend's clock starts: a time in 2027, in milliseconds since 1970. */
const STARTS_AT = 1_800_000_000_000;

/**
 * A backend with nothing stored, and a clock of its own that only `advance` moves. It reads no
 * pass's signature: a test says who calls, and Convex checks the pass itself.
 */
export function testBackend() {
  const clock = { now: STARTS_AT };
  const backend = convexTest(schema, {
    // Each module of this folder, without its tests and their helpers, whose names have two dots.
    ...import.meta.glob('./!(*.*.*)*.ts'),
    // convex-test finds this folder by the code Convex generates in it, which isn't committed.
    './_generated/api.js': async () => Promise.resolve({}),
    './here.ts': async () => Promise.resolve(hereFunctions(() => clock.now)),
  });
  return {
    /** The backend as any program reaches it, with no pass. */
    asNobody: backend,
    /**
     * The backend as a browser with a pass for `roomId` reaches it. `holder` is who the pass was
     * issued to: another browser each time, unless given.
     */
    as: (roomId: RoomId, holder: SessionUserId = createSessionUserId(() => crypto.randomUUID())) =>
      backend.withIdentity({ ...roomPassClaims(roomId, holder, clock.now), subject: holder }),
    /** Moves the server's clock on by `ms`. */
    advance: (ms: number) => {
      clock.now += ms;
    },
  };
}
