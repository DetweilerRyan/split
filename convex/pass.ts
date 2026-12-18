import type { Auth } from 'convex/server';

import { opensRoom } from '@/domain/room/roomPass';

/**
 * Fails unless the phone calling has a pass that opens the room. Each function calls it first, with
 * the room's id as the phone gave it. It gives who the pass was issued to: a browser's own id, not
 * a person's, which stays the same while the browser keeps its storage.
 * The browser picked it, so it shows only that the caller knows it: enough to keep one phone's row
 * from another, and not to count browsers.
 */
export async function checkPass(auth: Auth, roomId: string): Promise<string> {
  const pass = await auth.getUserIdentity();
  if (pass === null || !opensRoom(pass, roomId)) {
    throw new Error(`This phone has no pass for the room "${roomId}".`);
  }
  return pass.subject;
}
