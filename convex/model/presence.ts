import { z } from 'zod';

import { participantIdSchema } from '@/domain/receipt/participantId';
import { roomIdSchema } from '@/domain/room/roomId';
import { sessionUserIdSchema } from '@/domain/user/sessionUserId';
import { quoted } from '@/utils/quoted';

// What a heartbeat says that is the app's own, and so has a rule: the room, who is in it, and how
// often they'll say so. Each rule is the domain's schema. The presence component's own key comes
// with them, as ../presence.ts says: it has no rule, only a limit on its size.

/** How often a phone says it's still in a room, in milliseconds: the only interval the app uses. */
export const HEARTBEAT_MS = 10_000;

/**
 * The most characters the component's key may be: about six times the 156 its hook's is in 0.4.1.
 * The component reads 64 of its stored keys at once to find the phones that went quiet, and Convex
 * lets one function read 16 MiB, so without a limit a few very long keys stop that for every room.
 */
export const MOST_KEY = 1000;

const heartbeatSchema = z.object({
  roomId: roomIdSchema,
  // A person on the receipt, or a browser whose person hasn't joined it yet.
  userId: z.union([participantIdSchema, sessionUserIdSchema]),
  interval: z.literal(HEARTBEAT_MS),
  // Opaque: any text, of any form.
  key: z.string().max(MOST_KEY),
});

/** A heartbeat, checked. */
export type Heartbeat = z.infer<typeof heartbeatSchema>;

/** What a caller gave for one, before anything has checked it. */
type Said = {
  readonly roomId: string;
  readonly userId: string;
  readonly interval: number;
  readonly key: string;
};

/**
 * `said`, checked. Throws when any of it isn't what the app sends, naming which, the app's three
 * values, and the key's length alone. The app never causes it, so it's a plain error, written for the log.
 */
export function checkedHeartbeat(said: Said): Heartbeat {
  const result = heartbeatSchema.safeParse(said);
  if (result.success) return result.data;
  const failed = result.error.issues.map((issue) => String(issue.path[0])).join(', ');
  throw new Error(
    `Could not count ${quoted(said.userId)} as in room ${quoted(said.roomId)} every "${String(said.interval)}" ms, under a key of ${String(said.key.length)} characters. Not what the app sends: ${failed}.`,
  );
}
