import { Presence } from '@convex-dev/presence';
import { v } from 'convex/values';

import { parseRoomId } from '@/domain/room/roomId';
import { quoted } from '@/utils/quoted';

import { components } from './_generated/api';
import { mutation, query } from './_generated/server';

// Who's in each room now, kept by Convex's presence component. These three functions are the ones
// its `usePresence` hook calls, by these names, as its README has them.

const presence = new Presence(components.presence);

/** The longest id a phone may give for itself, or for one of its pages: several times what the app's are. */
const LONGEST_ID = 300;

/** The shortest and longest time between heartbeats a phone may name, in milliseconds. */
const INTERVALS = { min: 1000, max: 60_000 };

/**
 * Refuses what the component would take and be harmed by. It checks nothing it's given: an
 * interval that isn't a finite number stops its one worker, which takes quiet phones off every
 * room's list, and a long id is stored whole, in a list read whole. Each is a caller's mistake,
 * which the app never makes, so it throws a plain error written for the log, as rooms.ts does.
 */
function checkHeartbeat(heartbeat: {
  readonly roomId: string;
  readonly userId: string;
  readonly sessionId: string;
  readonly interval: number;
}): void {
  const stopped = `Could not count a phone as in room ${quoted(heartbeat.roomId)}`;
  if (parseRoomId(heartbeat.roomId) === null) throw new Error(`${stopped}: it is not a room id.`);
  const ids = { 'user id': heartbeat.userId, 'session id': heartbeat.sessionId };
  for (const [name, id] of Object.entries(ids)) {
    // Its length, not the id: the length is what's wrong, and nothing limits it.
    if (id.length > LONGEST_ID) {
      throw new Error(
        `${stopped}: its ${name} is ${String(id.length)} characters, and the most is ${String(LONGEST_ID)}.`,
      );
    }
  }
  // False for NaN too, which no comparison is true of.
  if (!(heartbeat.interval >= INTERVALS.min && heartbeat.interval <= INTERVALS.max)) {
    throw new Error(
      `${stopped}: the interval "${String(heartbeat.interval)}" is not between ${String(INTERVALS.min)} and ${String(INTERVALS.max)} milliseconds.`,
    );
  }
}

/**
 * Says a phone is in the room, as it does every `interval` milliseconds while its page shows. The
 * component counts its person offline once it hears nothing from any of their phones for two and a
 * half intervals.
 */
export const heartbeat = mutation({
  args: { roomId: v.string(), userId: v.string(), sessionId: v.string(), interval: v.number() },
  returns: v.object({ roomToken: v.string(), sessionToken: v.string() }),
  handler: async (ctx, heartbeat) => {
    checkHeartbeat(heartbeat);
    const { roomId, userId, sessionId, interval } = heartbeat;
    return presence.heartbeat(ctx, roomId, userId, sessionId, interval);
  },
});

/**
 * Everyone who has been in the room a heartbeat's `roomToken` is for, each once however many phones
 * they're on, and whether they're online now: those online first, then whoever left last. What it
 * returns is the component's own shape, which the component's hook reads.
 */
export const list = query({
  args: { roomToken: v.string() },
  returns: v.array(
    v.object({
      userId: v.string(),
      online: v.boolean(),
      lastDisconnected: v.number(),
      data: v.optional(v.any()),
    }),
  ),
  handler: async (ctx, { roomToken }) => presence.list(ctx, roomToken),
});

/** Counts a phone as gone at once, as its page hides or closes. */
export const disconnect = mutation({
  args: { sessionToken: v.string() },
  returns: v.null(),
  handler: async (ctx, { sessionToken }) => presence.disconnect(ctx, sessionToken),
});
