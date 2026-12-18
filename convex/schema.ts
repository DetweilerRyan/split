import { defineSchema, defineTable } from 'convex/server';
import { v } from 'convex/values';

/**
 * The server's copy of each room. Rooms and changes are kept as JSON text: Convex allows an object
 * 1,024 fields and only some field names, while an item's id may be any text, and a room's version
 * has an entry for each time a phone opened it.
 */
export default defineSchema({
  rooms: defineTable({
    roomId: v.string(),
    /** What the room says, as `SharedCopy` holds it in `src/utils/sharedDocument.ts`. */
    state: v.string(),
    /** Which changes have no row in `changes`, as they arrived within a whole state. */
    compacted: v.string(),
  }).index('by_room', ['roomId']),
  /** Each change the server can still send on by itself. */
  changes: defineTable({
    roomId: v.string(),
    phone: v.string(),
    seq: v.number(),
    change: v.string(),
  }).index('by_change', ['roomId', 'phone', 'seq']),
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
  }).index('by_phone', ['roomId', 'owner', 'phone']),
  /**
   * When each phone last said it's here, in milliseconds since 1970 by the server's clock. Apart
   * from `here`, so a phone that only says so again sends nothing to the others.
   */
  heard: defineTable({ roomId: v.string(), owner: v.string(), phone: v.string(), at: v.number() })
    .index('by_phone', ['roomId', 'owner', 'phone'])
    .index('by_time', ['roomId', 'at']),
});
