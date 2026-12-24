import { Presence } from '@convex-dev/presence';
import { v } from 'convex/values';

import { parseRoomId } from '@/domain/room/roomId';

import { components } from './_generated/api';
import { mutation, query } from './_generated/server';

// Who's in each room now, kept by Convex's presence component. These three functions are the ones
// its `usePresence` hook calls, by these names, as its README has them.

const presence = new Presence(components.presence);

/**
 * Says a phone is in the room, as it does every `interval` milliseconds while its page shows. The
 * component takes it off the list when it hears nothing for two and a half intervals.
 */
export const heartbeat = mutation({
  args: { roomId: v.string(), userId: v.string(), sessionId: v.string(), interval: v.number() },
  returns: v.object({ roomToken: v.string(), sessionToken: v.string() }),
  handler: async (ctx, { roomId, userId, sessionId, interval }) => {
    if (parseRoomId(roomId) === null) throw new Error("That isn't a room's id.");
    return presence.heartbeat(ctx, roomId, userId, sessionId, interval);
  },
});

/** Who's in the room a heartbeat's `roomToken` is for, each once however many phones they're on. */
export const list = query({
  args: { roomToken: v.string() },
  handler: async (ctx, { roomToken }) => presence.list(ctx, roomToken),
});

/** Takes a phone off the list at once, as its page hides or closes. */
export const disconnect = mutation({
  args: { sessionToken: v.string() },
  returns: v.null(),
  handler: async (ctx, { sessionToken }) => presence.disconnect(ctx, sessionToken),
});
