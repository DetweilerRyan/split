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
});
