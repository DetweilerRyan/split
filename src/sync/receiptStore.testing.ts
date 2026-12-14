import * as Y from 'yjs';
import {
  type ItemId,
  type Participant,
  type RoomSnapshot,
  itemIdSchema,
  participantFieldsSchema,
  participantId,
  roomMetaSchema,
} from '../domain/receipt/roomSnapshot';
import { ReceiptStore, claimKey } from './receiptStore';

/**
 * Item ids made in turn, `new-item-1`, `new-item-2` and so on, in place of the shell's clock and
 * randomness. The prefix keeps them apart from a seed's ids, such as `item-1`.
 */
export function itemIdsInTurn(): () => ItemId {
  let made = 0;
  return () => itemIdSchema.parse(`new-item-${++made}`);
}

/**
 * A room with no participants or items, connecting, titled Loading receipt…, for a test to start
 * from.
 */
export const EMPTY_SNAPSHOT: RoomSnapshot = {
  ...roomMetaSchema.parse({ title: 'Loading receipt…' }),
  participants: [],
  items: [],
  copy: 'none',
  whoIsHere: { status: 'opening' },
};

/** A store over `doc`, whose new items get the ids `itemIdsInTurn` makes. */
export function storeOver(doc: Y.Doc = new Y.Doc()): ReceiptStore {
  return new ReceiptStore(doc, itemIdsInTurn());
}

/**
 * A participant called `name`, shown in colour `colorIdx`, as the room reads one it stores: with the
 * id the room mints for the name. `name` needs a letter or digit, as every participant's does.
 */
export function participantNamed(name: string, colorIdx: number): Participant {
  const id = participantId(name);
  if (id === null) throw new Error(`"${name}" has no letter or digit, so it names nobody.`);
  return { id, ...participantFieldsSchema.parse({ name, colorIdx }) };
}

/** An item as a peer stores it: its fields as text or numbers, and who has claimed it. */
export type StoredItem = {
  readonly name: string;
  readonly en?: string;
  /** Its price, as the room stores it: a number, or text such as a price that didn't decode. */
  readonly eur: unknown;
  readonly claimedBy: readonly Participant[];
};

/** What a room holds, for `storeHolding`. Each part may be left out. */
export type StoredRoom = {
  /** The room's details, as its `meta` map stores them; any left out read as their defaults. */
  readonly meta?: Readonly<Record<string, unknown>>;
  /** The people on the receipt, in the order they were added. */
  readonly participants?: readonly Participant[];
  /** The items, in the receipt's order; the first is stored as `item-0`. */
  readonly items?: readonly StoredItem[];
  /** Which copy of the receipt the phone holds: the room's own, unless it says otherwise. */
  readonly copy?: RoomSnapshot['copy'];
  readonly whoIsHere?: RoomSnapshot['whoIsHere'];
};

/**
 * The snapshot a room holding `stored` shows. It's what `storeHolding` reads, so each value decodes,
 * and participants and items are filtered and ordered, as they are in the app.
 */
export function roomSnapshotOf(stored: StoredRoom): RoomSnapshot {
  return storeHolding(stored).getSnapshot();
}

/**
 * A real `ReceiptStore` over a room holding `stored`, for a container that reads and changes it. It
 * writes `stored` into an in-memory Yjs document in the shape peers store, so no network is
 * involved, and its new items get the ids `itemIdsInTurn` makes.
 */
export function storeHolding(stored: StoredRoom): ReceiptStore {
  const room = { ...emptyRoom, ...stored };
  const ydoc = new Y.Doc();
  const store = storeOver(ydoc);
  ydoc.transact(() => {
    const meta = ydoc.getMap<unknown>('meta');
    Object.entries(room.meta).forEach(([key, value]) => meta.set(key, value));
    const participants = ydoc.getMap<unknown>('participants');
    room.participants.forEach(({ id, name, colorIdx }, order) => {
      participants.set(id, mapOf({ id, name, colorIdx, order }));
    });
    const items = ydoc.getMap<unknown>('items');
    const claims = ydoc.getMap<unknown>('claims');
    room.items.forEach(({ claimedBy, ...item }, order) => {
      const id = itemIdSchema.parse(`item-${order}`);
      items.set(id, mapOf({ id, order, ...item }));
      claimedBy.forEach((participant) => claims.set(claimKey(id, participant.id), true));
    });
  });
  store.setCopy(room.copy);
  store.setWhoIsHere(room.whoIsHere);
  return store;
}

/** A Yjs map holding `entries`, as a peer stores a participant or an item. */
function mapOf(entries: Readonly<Record<string, unknown>>): Y.Map<unknown> {
  return new Y.Map(Object.entries(entries));
}

/** A connected, synced room with nothing in it, which `storeHolding` fills from what it's given. */
const emptyRoom: Required<StoredRoom> = {
  meta: {},
  participants: [],
  items: [],
  copy: 'current',
  whoIsHere: { status: 'online', here: [] },
};
