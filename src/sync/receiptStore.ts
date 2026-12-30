import type * as Y from 'yjs';

import type { Amount, Rate } from '@/domain/money/amount';
import type { CurrencyCode } from '@/domain/money/currency';
import type { RateDate } from '@/domain/money/rateDate';
import { type ParticipantId } from '@/domain/receipt/participantId';
import {
  type ChangeableAmount,
  type ItemId,
  type Participant,
  type ReceiptCopy,
  type RoomMeta,
  type RoomSnapshot,
  type WhoIsHere,
  receiptItemFieldsSchema,
  roomMetaSchema,
} from '@/domain/receipt/roomSnapshot';
import {
  addPerson,
  followRoom,
  readItems,
  readPeople,
  removePerson,
  renamePerson,
  setClaims,
  setExchange,
  setMeta,
  storedMeta,
  toggleClaim,
} from '@/domain/room/roomDocument';

export { type ClaimKey, claimKey } from '@/domain/room/roomDocument';

/** What makes the ids of the people added on this phone. */
export type NewIds = {
  /** Makes a new person's id, such as from `createParticipantId` and the shell's randomness. */
  readonly newPersonId: () => ParticipantId;
};

/**
 * Whether two stored records hold the same keys, each with the same value by `Object.is`. A value
 * that is itself a map or an array is a new object each time it's read, so it never counts as the
 * same; that only means it's decoded again.
 */
function sameEntries(
  a: Readonly<Record<string, unknown>>,
  b: Readonly<Record<string, unknown>>,
): boolean {
  const keys = Object.keys(a);
  return (
    keys.length === Object.keys(b).length &&
    keys.every((key) => Object.hasOwn(b, key) && Object.is(a[key], b[key]))
  );
}

// oxlint-disable-next-line functional/no-classes -- it wraps Yjs's own stateful types (a Y.Doc and its Y.Maps) for useSyncExternalStore, as the owner decided on #83.
export class ReceiptStore {
  private listeners = new Set<() => void>();
  private whoIsHere: WhoIsHere = { status: 'opening' };
  private copy: ReceiptCopy = 'none';
  private snapshot: RoomSnapshot;
  /** The room's details as last read, kept while what's stored is unchanged. */
  private storedMeta:
    | { readonly stored: Readonly<Record<string, unknown>>; readonly meta: RoomMeta }
    | undefined;

  /**
   * A store over the room's document `ydoc`, whose layout and changes are the domain's
   * (`roomDocument`). `ids` makes the ids of the people added here.
   */
  constructor(
    private readonly ydoc: Y.Doc,
    private readonly ids: NewIds,
  ) {
    this.snapshot = this.createSnapshot();
    followRoom(ydoc, () => this.publish());
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  readonly getSnapshot = (): RoomSnapshot => this.snapshot;

  /** Which copy of the receipt the phone holds, which the room's provider tracks. */
  setCopy(copy: ReceiptCopy): void {
    if (copy === this.copy) return;
    this.copy = copy;
    this.publish();
  }

  /** Who's in the room with you now, which the room's provider works out from Liveblocks. */
  setWhoIsHere(whoIsHere: WhoIsHere): void {
    this.whoIsHere = whoIsHere;
    this.publish();
  }

  /** Writes a tip or the bank charge, as `setMeta` in the domain does. */
  setMeta(key: ChangeableAmount, value: Amount): void {
    setMeta(this.ydoc, key, value);
  }

  /**
   * Writes the currency shown, its rate from `base`, the receipt's currency the rate is for, and the
   * rate's day, as one value, as `setExchange` does.
   */
  setExchangeRate(
    base: CurrencyCode,
    displayCurrency: CurrencyCode | null,
    rate: Rate | null,
    rateDate: RateDate | null,
  ): void {
    setExchange(this.ydoc, base, displayCurrency, rate, rateDate);
  }

  /**
   * Adds a person with this name, as someone new, and returns them. Returns `null`, and adds
   * nobody, when the name has no letter or digit.
   */
  addParticipant(name: string): Participant | null {
    return addPerson(this.ydoc, name, this.ids.newPersonId());
  }

  removeParticipant(id: ParticipantId): void {
    removePerson(this.ydoc, id);
  }

  /** Gives the person `id` a new name, as `renamePerson` in the domain does. */
  renameParticipant(id: ParticipantId, name: string): void {
    renamePerson(this.ydoc, id, name);
  }

  toggleClaim(itemId: ItemId, participantId: ParticipantId): void {
    toggleClaim(this.ydoc, itemId, participantId);
  }

  setClaims(itemId: ItemId, participantIds: readonly ParticipantId[], selected: boolean): void {
    setClaims(this.ydoc, itemId, participantIds, selected);
  }

  private publish(): void {
    this.snapshot = this.createSnapshot();
    this.listeners.forEach((listener) => listener());
  }

  /**
   * The room's details, decoded. While what's stored is unchanged, it's the same object as last
   * time, so a component given a decoded value, such as the purchase time, isn't given a new one
   * each time an item or a claim changes.
   */
  private readMeta(): RoomMeta {
    const stored = storedMeta(this.ydoc);
    if (this.storedMeta === undefined || !sameEntries(this.storedMeta.stored, stored)) {
      this.storedMeta = { stored, meta: roomMetaSchema.parse(stored) };
    }
    return this.storedMeta.meta;
  }

  private createSnapshot(): RoomSnapshot {
    const participants = readPeople(this.ydoc);
    // Items' prices are read against the room's currency.
    const meta = this.readMeta();
    // One schema reads every item, so a room's 200 items don't each build their own.
    const fieldsSchema = receiptItemFieldsSchema(meta.currency);
    return {
      ...meta,
      participants,
      items: readItems(this.ydoc, (stored) => fieldsSchema.parse(stored), participants),
      copy: this.copy,
      whoIsHere: this.whoIsHere,
    };
  }
}
