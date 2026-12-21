import { z } from 'zod';

import { type Cell, shownIn } from './_shared-document/cell';
import { encoded, heldText, isPlain, lent } from './_shared-document/held';
import { inListOrder } from './_shared-document/listOrder';
import { type ChangeStamp, changeStampSchema, later } from './_shared-document/stamp';
import {
  type Row,
  type State,
  EMPTY_STATE,
  applyChanges,
  entryAt,
  linkKey,
  mergeStates,
  rowId,
  receivedStateSchema,
  rowKey,
  sawBy,
} from './_shared-document/state';
import {
  type Version,
  heldFrom,
  missing,
  readVersion,
  versionSchema,
} from './_shared-document/version';
import {
  type Change,
  type PlacedWrite,
  type RowRef,
  type Write,
  changeSchema,
} from './_shared-document/write';

// A document many phones change offline, as copies that merge as equals. It knows nothing of what
// the document holds. sharedDocument.readme.md says how to build on it. Import only this module:
// the parts it's built from are in _shared-document/.

export { type RowRef, type Version, type Write, heldText, lent, missing, readVersion };

const copySchema = z
  .strictObject({
    state: receivedStateSchema,
    /** The changes this copy can still send one by one, each phone's in order. */
    log: z.array(changeSchema).readonly(),
    /** For each phone, how many of its changes are no longer in `log`. */
    compacted: versionSchema,
  })
  .readonly();
/** One copy of a document: what it knows, and what it can send another copy. */
export type SharedCopy = z.infer<typeof copySchema>;

export function emptyCopy(): SharedCopy {
  return { state: EMPTY_STATE, log: [], compacted: {} };
}

/** Which changes `copy` holds. */
export function versionOf(copy: SharedCopy): Version {
  return copy.state.version;
}

declare const storedMark: unique symbol;
/**
 * A copy, or a part of one, that `storable` has made ready for storage or for JSON. Take this type
 * wherever a copy leaves, so that giving the copy itself fails the type check.
 */
export type Stored<T> = T & { readonly [storedMark]: true };

/**
 * A copy, or any part of one, as storage or another copy can hold it: with each date, time or URL
 * in it as a tagged object JSON can hold. Store or send this, never the copy itself, since JSON
 * and a device's storage would each make something else of a date. `loadCopy` and `receive` read
 * it back. It's `held` itself when it holds no such value.
 */
export function storable<T>(held: T): Stored<T> {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- A copy types each value as unknown, so what `encoded` gives has the type of what it was given, which TypeScript can't follow through a walk of any value. Only this function marks one as stored.
  return encoded(held) as Stored<T>;
}

/**
 * `value` as storage gives it back: through JSON, which holds no `undefined`, `-0` or infinity. So
 * a copy in use and the same copy stored never differ. Undefined when JSON can't hold it.
 */
function asStored(value: unknown): unknown {
  try {
    const stored: unknown = JSON.parse(JSON.stringify(encoded(value)));
    return stored;
  } catch {
    return undefined;
  }
}

/** The copy in `stored`, or null when this app can't read it, such as one a newer app stored. */
export function loadCopy(stored: unknown): SharedCopy | null {
  return copySchema.safeParse(stored).data ?? null;
}

// Reading

/** A row as it's listed: what it was given when added, and its values now. */
export type SharedRow = {
  readonly id: string;
  readonly given: Readonly<Record<string, unknown>>;
  readonly values: Readonly<Record<string, unknown>>;
};

/** What a document says now. Any phone may have written any of it, so parse each value. */
export type SharedView = {
  readonly values: Readonly<Record<string, unknown>>;
  /** A table's rows, in list order, less those removed. */
  readonly rows: (table: string) => readonly SharedRow[];
  /** The value of the link from one row to another, or undefined when it was never set. */
  readonly link: (link: string, from: RowRef, to: RowRef) => unknown;
};

/** What each cell shows, for a caller to hold: a URL among them is lent, never the copy's own. */
function valuesOf(cells: Row['values']): Readonly<Record<string, unknown>> {
  return Object.fromEntries(
    Object.entries(cells).map(([name, cell]) => [name, lent(shownIn(cell))]),
  );
}

/** `values` for a caller to hold, as `valuesOf` gives a row's. */
function lentAll(values: Readonly<Record<string, unknown>>): Readonly<Record<string, unknown>> {
  return Object.fromEntries(Object.entries(values).map(([name, value]) => [name, lent(value)]));
}

/** Every row of a table that was added, removed or not, in list order. */
function listed(state: State, table: string) {
  return inListOrder(
    Object.entries(entryAt(state.tables, table) ?? {}).flatMap(
      ([key, { added, values, removed }]) =>
        added === null ? [] : [{ id: rowId(key), ...added, values, removed }],
    ),
  );
}

export function readCopy({ state }: SharedCopy): SharedView {
  return {
    values: valuesOf(state.values),
    rows: (table) =>
      listed(state, table)
        .filter(({ removed }) => !removed)
        .map(({ id, given, values }) => ({ id, given: lentAll(given), values: valuesOf(values) })),
    link(link, from, to) {
      const cell = entryAt(entryAt(state.links, link), linkKey(from, to));
      return cell === undefined ? undefined : lent(shownIn(cell));
    },
  };
}

/**
 * The values of `cell`'s writes, in the order every copy puts them in, so the last is the one
 * `readCopy` shows. A cell is a value's writes that none has replaced.
 */
export function writtenIn(cell: Cell): readonly unknown[] {
  return cell.toSorted((a, b) => (later(a, b) === a ? 1 : -1)).map(({ value }) => lent(value));
}

/**
 * A table's rows as `copy` stores them, in list order, less those removed. For
 * sharedDefinition.ts, which reads each value's writes that none has replaced. After `record`,
 * or `receive` of single changes, a row that didn't change is the same object as before. After a
 * merge of whole states, every row both held is new, which a description's reader allows for.
 */
export function storedRows(
  { state }: SharedCopy,
  table: string,
): readonly { readonly id: string; readonly row: Row }[] {
  const rows = entryAt(state.tables, table) ?? {};
  return listed(state, table).flatMap(({ id, removed }) => {
    const row = entryAt(rows, rowKey(id));
    return removed || row === undefined ? [] : [{ id, row }];
  });
}

/** The writes of the link from one row to another that none has replaced, if it was ever set. */
export function storedLink(
  { state }: SharedCopy,
  link: string,
  from: RowRef,
  to: RowRef,
): Cell | undefined {
  return entryAt(entryAt(state.links, link), linkKey(from, to));
}

// Writing

/** The rows of a document as writes add and remove them, starting from `state`'s. */
function rowsFrom(state: State) {
  /** A table's last row listed, removed or not, and those a write can be about. */
  function open(table: string) {
    const rows = listed(state, table);
    const live = new Set(rows.flatMap(({ id, removed }) => (removed ? [] : [id])));
    return { last: rows.at(-1)?.id ?? null, live };
  }
  const tables = new Map<string, ReturnType<typeof open>>();
  function tableOf(table: string) {
    const found = tables.get(table) ?? open(table);
    tables.set(table, found);
    return found;
  }
  return {
    isLive: ({ table, id }: RowRef) => tableOf(table).live.has(id),
    /** Adds a row, and returns the one it goes after. */
    add({ table, id }: RowRef) {
      const { last, live } = tableOf(table);
      tables.set(table, { last: id, live: live.add(id) });
      return last;
    },
    /** Removes a row. The next one added still goes after it. */
    remove({ table, id }: RowRef) {
      tableOf(table).live.delete(id);
    },
  };
}

/** Whether `write` can be made to a document of `state` in which `isLive` says which rows are there. */
function canMake(state: State, isLive: (row: RowRef) => boolean, write: Write): boolean {
  switch (write.kind) {
    case 'setValues':
      return true;
    case 'addRow': {
      const held = entryAt(entryAt(state.tables, write.table), rowKey(write.id));
      return held === undefined && !isLive(write);
    }
    case 'setRow':
    case 'removeRow':
      return isLive(write);
    case 'setLink':
      return isLive(write.from) && isLive(write.to);
  }
}

/**
 * `writes` with each new row put after the last its table lists, or null when one can't be made:
 * one that adds an id the table has held, or writes to a row it doesn't list.
 */
function placed(state: State, writes: readonly Write[]): readonly PlacedWrite[] | null {
  const rows = rowsFrom(state);
  const made: PlacedWrite[] = [];
  for (const write of writes) {
    if (!canMake(state, rows.isLive, write)) return null;
    if (write.kind === 'removeRow') rows.remove(write);
    made.push(write.kind === 'addRow' ? { ...write, after: rows.add(write) } : write);
  }
  return made;
}

/** Whether `write` is one that only sets values, and sets none. */
function setsNothing(write: Change['writes'][number]): boolean {
  const setsOnly = write.kind === 'setValues' || write.kind === 'setRow';
  return setsOnly && Object.keys(write.values).length === 0;
}

/**
 * Whether JSON kept `asked` exactly as `stored`. It leaves out `undefined`, and turns `NaN` and a
 * date into something else. It follows `asked` only as deep as `stored` goes, which has a limit.
 */
function isKept(asked: unknown, stored: unknown): boolean {
  if (typeof asked !== 'object' || asked === null) return asked === stored;
  if (typeof stored !== 'object' || stored === null) return false;
  const held = heldText(asked);
  if (held !== null) return held === heldText(stored);
  // A `Map`, a `Set` or a pattern would be stored as an empty object.
  if (!isPlain(asked)) return false;
  if (Array.isArray(asked) !== Array.isArray(stored)) return false;
  const [parts, kept] = [Object.entries(asked), new Map(Object.entries(stored))];
  return parts.length === kept.size && parts.every(([key, part]) => isKept(part, kept.get(key)));
}

/**
 * `copy` once `phone` has made `writes`, together. Null, and nothing recorded, when a write can't
 * be made: to a row that isn't listed, of an id used before, past a limit in `write.ts`, one that
 * sets nothing, or one with a value JSON wouldn't keep exactly, such as `undefined` or `NaN`.
 *
 * `phone` is a random id made each time a copy is loaded, and never stored. A phone that reloads
 * after a failed save would otherwise number two changes alike, and copies would differ for good.
 */
export function record(
  copy: SharedCopy,
  phone: string,
  writes: readonly Write[],
): SharedCopy | null {
  const { state } = copy;
  const at: ChangeStamp = { phone, seq: heldFrom(state.version, phone) + 1 };
  const asked = placed(state, writes);
  const change = changeSchema.safeParse(
    asStored({ at, saw: sawBy(state, phone, writes), writes: asked }),
  ).data;
  // A change JSON didn't keep exactly wasn't made as asked, and mustn't look so. Nor was a write
  // that sets nothing.
  if (change === undefined || !isKept(asked, change.writes)) return null;
  if (change.writes.some(setsNothing)) return null;
  // Nor was one in a change the copy can't read, from which it takes nothing.
  const made = receiveChanges(copy, [change]);
  return made === copy ? null : made;
}

// Syncing

/** What one copy sends another: the changes it lacks, or all this copy knows. */
export type SyncMessage =
  | { readonly kind: 'changes'; readonly changes: readonly Change[] }
  | { readonly kind: 'whole'; readonly state: State };

const messageSchema = z.discriminatedUnion('kind', [
  // Each change is read on its own, so one bad one never holds up another phone's.
  z
    .strictObject({ kind: z.literal('changes'), changes: z.array(z.unknown()).readonly() })
    .readonly(),
  z.strictObject({ kind: z.literal('whole'), state: receivedStateSchema }).readonly(),
]);

/**
 * What `copy` sends a copy whose version is `theirs`: the changes it lacks, or the whole state when
 * `copy` no longer has those one by one. A version it can't read counts as holding none.
 */
export function messageFor(copy: SharedCopy, theirs: unknown): Stored<SyncMessage> {
  const version = readVersion(theirs) ?? {};
  if (missing(copy.compacted, version).length > 0) {
    return storable({ kind: 'whole', state: copy.state });
  }
  const changes = copy.log.filter(({ at }) => at.seq > heldFrom(version, at.phone));
  return storable({ kind: 'changes', changes });
}

const anyChangeSchema = z.looseObject({ at: changeStampSchema });

/**
 * Whether this app can read all of `message`. One it can't is from a newer app, or broken. `receive`
 * takes what it can and claims no more, so nothing is lost: an updated app asks for the rest.
 */
export function isReadable(message: unknown): boolean {
  const read = messageSchema.safeParse(message).data;
  if (read === undefined) return false;
  return (
    read.kind === 'whole' ||
    read.changes.every((change) => {
      const stamped = anyChangeSchema.safeParse(change).success;
      return !stamped || changeSchema.safeParse(change).success;
    })
  );
}

/** What a change waits for is named by the phone and number of the change that ends the wait. */
function waitKey(phone: string, seq: number): string {
  return `${phone} ${String(seq)}`;
}

/** The changes a copy is taking: what it has heard so far, those taken, and those that wait. */
type Taking = {
  // oxlint-disable-next-line readonly/types -- filled in place, as the two below are: thousands of changes then cost thousands of steps, not millions.
  readonly held: Map<string, number>;
  // oxlint-disable-next-line readonly/types -- as above.
  readonly taken: Change[];
  // oxlint-disable-next-line readonly/types -- as above.
  readonly parked: Map<string, Change[]>;
};

/** The change that `change` must wait for, as `waitKey` names it, if any. */
function waitsFor(held: ReadonlyMap<string, number>, { at, saw }: Change): string | undefined {
  const count = held.get(at.phone) ?? 0;
  if (at.seq > count + 1) return waitKey(at.phone, at.seq - 1);
  const lacked = Object.entries(saw).find(([other, upTo]) => (held.get(other) ?? 0) < upTo);
  return lacked === undefined ? undefined : waitKey(...lacked);
}

/** Takes `first` if it can, then each change that only waited for one taken here. */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- `taking` is what this fills.
function offer({ held, taken, parked }: Taking, first: Change): void {
  const offered = [first];
  // The loop reaches what's added to the list as it goes.
  for (const next of offered) {
    if (next.at.seq <= (held.get(next.at.phone) ?? 0)) continue;
    const wait = waitsFor(held, next);
    if (wait === undefined) {
      held.set(next.at.phone, next.at.seq);
      taken.push(next);
      // One at a time: a list of a hundred thousand, spread into one call, runs out of stack.
      for (const woken of parked.get(waitKey(next.at.phone, next.at.seq)) ?? [])
        offered.push(woken);
    } else {
      const waiting = parked.get(wait) ?? [];
      waiting.push(next);
      parked.set(wait, waiting);
    }
  }
}

/**
 * Those of `changes` a copy at `version` takes, in an order it can take them: the order they came
 * in, but for those that had to wait. Each is the next of its phone's, and the copy has heard all
 * it says it saw. It leaves out one it holds, one whose earlier changes haven't arrived, and
 * anything it can't read.
 *
 * A change that waits for another is looked at again only once that one is taken, so the work grows
 * with the number of changes, not its square, whatever order a hostile phone sends them in.
 */
function nextChanges(version: Version, changes: readonly unknown[]): readonly Change[] {
  const taking: Taking = { held: new Map(Object.entries(version)), taken: [], parked: new Map() };
  for (const value of changes) {
    const { data: change } = changeSchema.safeParse(value);
    if (change !== undefined) offer(taking, change);
  }
  return taking.taken;
}

function receiveChanges(copy: SharedCopy, changes: readonly unknown[]): SharedCopy {
  const taken = nextChanges(copy.state.version, changes);
  if (taken.length === 0) return copy;
  return {
    ...copy,
    state: applyChanges(copy.state, taken),
    log: [...copy.log, ...taken],
  };
}

/**
 * `copy` once it has merged another's whole state. Where that held a phone's changes this copy
 * lacked, its log can no longer send that phone's changes one by one, so it drops them.
 */
function receiveWhole(copy: SharedCopy, whole: State): SharedCopy {
  const state = mergeStates(copy.state, whole);
  const lacked = missing(state.version, copy.state.version);
  const compacted = {
    ...copy.compacted,
    ...Object.fromEntries(lacked.map(({ phone, upTo }) => [phone, upTo])),
  };
  return {
    state,
    log: copy.log.filter(({ at }) => at.seq > heldFrom(compacted, at.phone)),
    compacted,
  };
}

/**
 * `copy` once it has received `message` from another copy, whatever that sent. It takes what it
 * can, never throws, and may receive a message twice, out of order or cut short.
 */
export function receive(copy: SharedCopy, message: unknown): SharedCopy {
  const read = messageSchema.safeParse(asStored(message)).data;
  if (read === undefined) return copy;
  return read.kind === 'changes'
    ? receiveChanges(copy, read.changes)
    : receiveWhole(copy, read.state);
}

/**
 * Up to which of `phone`'s changes the copies together can't send one by one. Each holds the
 * phone's changes from past its own mark up to its version. Where the one with the lower mark
 * reaches the other's, their logs join with no gap, and the lower mark stands.
 */
function joinedMark(a: SharedCopy, b: SharedCopy, phone: string): number {
  const [low, high] =
    heldFrom(a.compacted, phone) <= heldFrom(b.compacted, phone) ? [a, b] : [b, a];
  const reaches = heldFrom(low.state.version, phone) >= heldFrom(high.compacted, phone);
  return heldFrom((reaches ? low : high).compacted, phone);
}

/** `changes` with each phone's in the order it made them, and each once. Phones keep their places. */
function inOwnOrder(changes: readonly Change[]): readonly Change[] {
  const once = new Map(changes.map((change) => [waitKey(change.at.phone, change.at.seq), change]));
  const byPhone = Map.groupBy(once.values(), ({ at }) => at.phone);
  const next = new Map<string, number>();
  return [...once.values()].flatMap(({ at: { phone } }) => {
    const own = (byPhone.get(phone) ?? []).toSorted((x, y) => x.at.seq - y.at.seq);
    const index = next.get(phone) ?? 0;
    next.set(phone, index + 1);
    return own.slice(index, index + 1);
  });
}

/**
 * Two copies kept on one device, as one: such as a tab's, and the one another tab stored. It holds
 * what both do, and can still send one by one every change that either could. `receive` can't do
 * this: it would take the other's as a whole state, and forget which of its changes were unsent.
 * Only join copies this device made. Another's would be trusted as a whole state is.
 */
export function joinCopies(mine: SharedCopy, other: SharedCopy): SharedCopy {
  const state = mergeStates(mine.state, other.state);
  const marks = Object.keys(state.version).map(
    (phone) => [phone, joinedMark(mine, other, phone)] as const,
  );
  const compacted: Version = Object.fromEntries(marks.filter(([, mark]) => mark > 0));
  return {
    state,
    log: inOwnOrder([...mine.log, ...other.log]).filter(
      ({ at }) => at.seq > heldFrom(compacted, at.phone),
    ),
    compacted,
  };
}

/** `copy` without its log, to save space. It sends its whole state from then on. */
export function compact({ state }: SharedCopy): SharedCopy {
  return { state, log: [], compacted: state.version };
}
