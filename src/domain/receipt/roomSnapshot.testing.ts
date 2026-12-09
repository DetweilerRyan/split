import {
  type Participant,
  type ReceiptItem,
  type RoomSnapshot,
  itemIdSchema,
  participantId,
  receiptItemFieldsSchema,
  roomMetaSchema,
} from './roomSnapshot';

/**
 * A participant called `name`, with the id the room would mint for it, shown in colour `colorIdx`.
 * `name` needs a letter or digit, as every participant's does.
 */
export function participantNamed(name: string, colorIdx: number): Participant {
  const id = participantId(name);
  if (id === null) throw new Error(`"${name}" has no letter or digit, so it names nobody.`);
  return { id, name, colorIdx };
}

/** An item as a peer stores it: its fields as text or numbers, and who has claimed it. */
export type StoredItem = {
  readonly name: string;
  readonly en?: string;
  /** Its price, as the room stores it: a number, or text such as a price that didn't decode. */
  readonly eur: unknown;
  readonly claimedBy: readonly Participant[];
};

/** What a room holds, as peers store it, for `roomSnapshotOf`. Each part may be left out. */
export type StoredRoom = {
  /** The room's details, as its `meta` map stores them; any left out read as their defaults. */
  readonly meta?: Readonly<Record<string, unknown>>;
  readonly participants?: readonly Participant[];
  readonly items?: readonly StoredItem[];
  readonly connection?: RoomSnapshot['connection'];
  readonly peers?: RoomSnapshot['peers'];
};

/**
 * The snapshot a room holding `stored` shows, read through the room's own schemas, so each value is
 * one a peer could store, and one that doesn't decode reads as it would in the app. Connected, with
 * no peers, unless `stored` says otherwise.
 */
export function roomSnapshotOf(stored: StoredRoom): RoomSnapshot {
  const room = { ...emptyRoom, ...stored };
  const meta = roomMetaSchema.parse(room.meta);
  const fields = receiptItemFieldsSchema(meta.currency);
  const items = room.items.map(({ claimedBy, ...item }, order): ReceiptItem => ({
    id: itemIdSchema.parse(`item-${order}`),
    ...fields.parse({ ...item, order }),
    claims: Object.fromEntries(claimedBy.map(({ id }) => [id, true])),
  }));
  return {
    ...meta,
    participants: room.participants,
    items,
    connection: room.connection,
    peers: room.peers,
  };
}

/** A connected room with nothing in it, which `roomSnapshotOf` fills from what it's given. */
const emptyRoom: Required<StoredRoom> = {
  meta: {},
  participants: [],
  items: [],
  connection: { status: 'connected' },
  peers: [],
};
