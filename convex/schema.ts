import { defineSchema, defineTable } from 'convex/server';
import { v } from 'convex/values';

export default defineSchema({
  // One row for each room: its Yjs document, as one Yjs update.
  rooms: defineTable({ roomId: v.string(), doc: v.bytes() }).index('by_roomId', ['roomId']),
});
