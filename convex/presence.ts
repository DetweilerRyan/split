import { Presence } from '@convex-dev/presence';
import { v } from 'convex/values';

import { components } from './_generated/api';
import { mutation, query } from './_generated/server';
import { checkedHeartbeat } from './model/presence';

// Who's in each room now, kept by Convex's presence component. These three functions are the ones
// its `usePresence` hook calls, by these names and with these arguments, as its README has them.

const presence = new Presence(components.presence);

/**
 * Says a phone is in the room, as it does every `interval` milliseconds while its page shows. The
 * component counts its person offline once it hears nothing from any of their phones for two and a
 * half intervals.
 *
 * `sessionId` is the component's opaque key, not an id of the app's. Its hook makes one for each
 * open view of a room, and the component uses it only to tell a person's phones and tabs apart.
 * So nothing here reads it or checks its form: it goes to the component as it came, held only to
 * a size. It is unrelated to the domain's `SessionUserId`, a browser's own id, which arrives as
 * `userId`.
 */
export const heartbeat = mutation({
  args: {
    roomId: v.string(),
    userId: v.string(),
    // The component's opaque key, passed on unread. See above.
    sessionId: v.string(),
    interval: v.number(),
  },
  returns: v.object({ roomToken: v.string(), sessionToken: v.string() }),
  handler: async (ctx, { sessionId: key, ...said }) => {
    const { roomId, userId, interval } = checkedHeartbeat({ ...said, key });
    return presence.heartbeat(ctx, roomId, userId, key, interval);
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
