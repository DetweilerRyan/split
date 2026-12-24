import { defineSchema, defineTable } from 'convex/server';
import { v } from 'convex/values';

/** The server's copy of each room, and who's in each now. */
export default defineSchema({
  rooms: defineTable({
    roomId: v.string(),
    /** The room's Yjs document, as the one update that makes it. */
    doc: v.bytes(),
    /** The document's state vector, kept beside it so a phone that watches it loads no document. */
    vector: v.bytes(),
    /**
     * How many times the document has changed. A state vector doesn't count what was deleted, so a
     * phone watches this to hear of a change.
     */
    rev: v.number(),
  }).index('by_room', ['roomId']),
  /**
   * Each phone in a room now, and who it is, or null before it says. `owner` is who the pass that
   * put it there was issued to. A row is found by owner and phone together, so only its owner
   * reaches it.
   */
  here: defineTable({
    roomId: v.string(),
    owner: v.string(),
    phone: v.string(),
    person: v.union(v.string(), v.null()),
    /** Whether its page is hidden, so it's still listed, as away. Missing counts as false. */
    away: v.optional(v.boolean()),
  }).index('by_phone', ['roomId', 'owner', 'phone']),
  /**
   * When each phone last said it's here, in milliseconds since 1970 by the server's clock. One that's
   * away has a later time, so it's taken off when its longer wait ends. Apart from `here`, so a
   * phone that only says so again sends nothing to the others.
   */
  heard: defineTable({ roomId: v.string(), owner: v.string(), phone: v.string(), at: v.number() })
    .index('by_phone', ['roomId', 'owner', 'phone'])
    .index('by_time', ['roomId', 'at'])
    .index('by_age', ['at']),
});
