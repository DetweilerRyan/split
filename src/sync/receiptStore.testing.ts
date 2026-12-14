import * as Y from 'yjs';
import {
  type ItemId,
  type Participant,
  type ParticipantId,
  type RoomSnapshot,
  itemIdSchema,
  participantIdSchema,
  roomMetaSchema,
  shownName,
} from '../domain/receipt/roomSnapshot';
import { personIdFor } from '../domain/receipt/roomSnapshot.testing';
import { type NewIds, ReceiptStore, claimKey } from './receiptStore';

/**
 * Item ids made in turn, `new-item-1`, `new-item-2` and so on, in place of the shell's clock and
 * randomness. The prefix keeps them apart from a seed's ids, such as `item-1`.
 */
export function itemIdsInTurn(): () => ItemId {
  let made = 0;
  return () => itemIdSchema.parse(`new-item-${++made}`);
}

/**
 * Person ids made in turn, ending `…-000000000001`, `…-000000000002` and so on, in place of the
 * shell's randomness. Each is a person id of the room's own form. Ids made for different `phone`s
 * never match, as random ones from different phones never do.
 */
export function personIdsInTurn(phone = 0): () => ParticipantId {
  let made = 0;
  return () => personIdNumbered(++made, phone);
}

/** The person id `personIdsInTurn` makes `number`th. */
export function personIdNumbered(number: number, phone = 0): ParticipantId {
  const digits = number.toString(16).padStart(12, '0');
  const from = phone.toString(16).padStart(3, '0');
  return participantIdSchema.parse(`urn:split:person:00000000-0000-4000-8${from}-${digits}`);
}

/** Ids made in turn for the people and items a test store adds, on `phone`, as `personIdsInTurn`. */
export function idsInTurn(phone = 0): NewIds {
  return { newItemId: itemIdsInTurn(), newPersonId: personIdsInTurn(phone) };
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

/** A store over `doc`, whose new people and items get the ids `idsInTurn` makes for `phone`. */
export function storeOver(doc: Y.Doc = new Y.Doc(), phone = 0): ReceiptStore {
  return new ReceiptStore(doc, idsInTurn(phone));
}

/**
 * A participant called `name`, shown in colour `colorIdx`, and with `number` after their name, as
 * the room reads one it stores. Their id is the one `personIdFor` gives the name and number, so
 * two people with one name have different ids. A room that `storeHolding` fills lists them in
 * colour `colorIdx` when they're at that place, wrapped after 7, and numbers them by their place,
 * whatever `number` they're given.
 */
export function participantNamed(
  name: string,
  colorIdx: number,
  number: number | null = null,
): Participant {
  return { id: personIdFor(shownName({ name, number })), name, number, colorIdx };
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
  /**
   * The people on the receipt, in the order they were added; each is shown in the colour of their
   * place, whatever `colorIdx` they're given.
   */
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
    const persons = ydoc.getMap<unknown>('persons');
    room.participants.forEach(({ id, name }) => persons.set(id, mapOf({ name })));
    ydoc.getArray<unknown>('joinOrder').push(room.participants.map(({ id }) => id));
    const items = ydoc.getMap<unknown>('items');
    const claims = ydoc.getMap<unknown>('claims');
    const ids = room.items.map((_item, order) => itemIdSchema.parse(`item-${order}`));
    room.items.forEach(({ claimedBy, ...item }, order) => {
      const id = ids[order] ?? itemIdSchema.parse(`item-${order}`);
      items.set(id, mapOf(item));
      claimedBy.forEach((participant) => claims.set(claimKey(id, participant.id), true));
    });
    ydoc.getArray<unknown>('itemOrder').push(ids);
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
