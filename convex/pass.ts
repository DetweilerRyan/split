import type { Auth } from 'convex/server';
import { ConvexError } from 'convex/values';

import { opensRoom } from '@/domain/room/roomPass';
import { NO_PASS } from '@/domain/room/roomRefusals';

/**
 * Fails unless the phone calling has a pass that opens the room. Each function calls it first, with
 * the room's id as the phone gave it. It gives who the pass was issued to: an id our server picked
 * for the browser, not a person's, which stays the same while the browser keeps its cookie. No
 * browser can ask as another. A program that sends no cookie is given a new id each time, so the
 * ids don't count browsers.
 */
export async function checkPass(auth: Auth, roomId: string): Promise<string> {
  const pass = await auth.getUserIdentity();
  if (pass === null || !opensRoom(pass, roomId)) {
    throw new ConvexError(NO_PASS);
  }
  return pass.subject;
}
