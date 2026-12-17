import type { Auth } from 'convex/server';

import { opensRoom } from '@/domain/room/roomPass';

/**
 * Fails unless the phone calling has a pass that opens the room. Each function calls it first, with
 * the room's id as the phone gave it.
 */
export async function checkPass(auth: Auth, roomId: string): Promise<void> {
  if (!opensRoom(await auth.getUserIdentity(), roomId)) {
    throw new Error(`This phone has no pass for the room "${roomId}".`);
  }
}
