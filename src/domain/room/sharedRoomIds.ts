import {
  type ItemId,
  type ParticipantId,
  itemIdSchema,
  participantIdSchema,
} from '@/domain/receipt/roomSnapshot';
import { createShortId } from '@/utils/shortId';

/** Makes the ids a shared room needs. Each is unique within the room, and only there. */
export type SharedRoomIds = {
  /** A new id for this phone, made each time it loads its copy of the room, and never stored. */
  readonly phone: () => string;
  readonly person: () => ParticipantId;
  readonly item: () => ItemId;
};

/**
 * Makes a shared room's ids from `randomBytes`, such as
 * `(count) => crypto.getRandomValues(new Uint8Array(count))` in the shell. They're short because a
 * room repeats them in every claim and every value. The room's own id stays a UUID: whoever has it
 * can open the room.
 */
export function sharedRoomIds(randomBytes: (count: number) => Readonly<Uint8Array>): SharedRoomIds {
  return {
    phone: () => createShortId(randomBytes),
    person: () => participantIdSchema.parse(createShortId(randomBytes)),
    item: () => itemIdSchema.parse(createShortId(randomBytes)),
  };
}
