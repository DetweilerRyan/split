import { z } from 'zod';

import { inListOrder } from './_shared-document/listOrder';
import { type ChangeStamp, changeStampSchema } from './_shared-document/stamp';
import {
  type Row,
  type State,
  EMPTY_STATE,
  entryAt,
  linkKey,
  mergeStates,
  rowId,
  rowKey,
  stateSchema,
  statesOf,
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

export { type RowRef, type Version, type Write, missing, readVersion };

const copySchema = z
  .strictObject({
    state: stateSchema,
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

/**
 * `value` as storage gives it back: through JSON, which holds no `undefined`, `-0` or infinity. So
 * a copy in use and the same copy stored never differ. Undefined when JSON can't hold it.
 */
function asStored(value: unknown): unknown {
  try {
    const stored: unknown = JSON.parse(JSON.stringify(value));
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

function valuesOf(cells: Row['values']): Readonly<Record<string, unknown>> {
  return Object.fromEntries(Object.entries(cells).map(([name, { value }]) => [name, value]));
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
        .map(({ id, given, values }) => ({ id, given, values: valuesOf(values) })),
    link: (link, from, to) => entryAt(entryAt(state.links, link), linkKey(from, to))?.value,
  };
}

// Writing

/** Where a table's next row goes, and which of its rows can be written, as writes are placed. */
type Place = { readonly last: string | null; readonly live: ReadonlySet<string> };

function placeIn(state: State, table: string): Place {
  const rows = listed(state, table);
  return {
    last: rows.at(-1)?.id ?? null,
    live: new Set(rows.flatMap(({ id, removed }) => (removed ? [] : [id]))),
  };
}

/** `place` once a row with the id `id` has been added to it. */
function withRow({ live }: Place, id: string): Place {
  return { last: id, live: new Set([...live, id]) };
}

/** `place` once the row with the id `id` has been removed. The next row still goes after it. */
function withoutRow({ last, live }: Place, id: string): Place {
  return { last, live: new Set([...live].filter((each) => each !== id)) };
}

/**
 * `writes` with each new row put after the last its table lists, or null when one can't be made:
 * one that adds an id the table has held, or writes to a row it doesn't list.
 */
function placed(state: State, writes: readonly Write[]): readonly PlacedWrite[] | null {
  const places = new Map<string, Place>();
  function place(table: string) {
    const known = places.get(table) ?? placeIn(state, table);
    places.set(table, known);
    return known;
  }
  function isLive({ table, id }: RowRef) {
    return place(table).live.has(id);
  }
  function isHeld({ table, id }: RowRef) {
    return isLive({ table, id }) || entryAt(entryAt(state.tables, table), rowKey(id)) !== undefined;
  }
  function canMake(write: Write): boolean {
    if (write.kind === 'setValues') return true;
    if (write.kind === 'setLink') return isLive(write.from) && isLive(write.to);
    return write.kind === 'addRow' ? !isHeld(write) : isLive(write);
  }
  function put(write: Write): PlacedWrite {
    if (write.kind !== 'addRow' && write.kind !== 'removeRow') return write;
    const before = place(write.table);
    if (write.kind === 'removeRow') {
      places.set(write.table, withoutRow(before, write.id));
      return write;
    }
    places.set(write.table, withRow(before, write.id));
    return { ...write, after: before.last };
  }
  const made: PlacedWrite[] = [];
  for (const write of writes) {
    if (!canMake(write)) return null;
    made.push(put(write));
  }
  return made;
}

/**
 * `copy` once `phone` has made `writes`, together. Null, and nothing recorded, when a write can't
 * be made: to a row that isn't listed, of an id used before, or past a limit in `write.ts`.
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
  const at: ChangeStamp = {
    // Only a hostile phone reaches the highest tick. Stamps then go by phone and sequence alone.
    tick: Math.min(state.tick + 1, Number.MAX_SAFE_INTEGER),
    phone,
    seq: heldFrom(state.version, phone) + 1,
  };
  const change = changeSchema.safeParse(asStored({ at, writes: placed(state, writes) })).data;
  return change === undefined ? null : receiveChanges(copy, [change]);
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
  z.strictObject({ kind: z.literal('whole'), state: stateSchema }).readonly(),
]);

/**
 * What `copy` sends a copy whose version is `theirs`: the changes it lacks, or the whole state when
 * `copy` no longer has those one by one. A version it can't read counts as holding none.
 */
export function messageFor(copy: SharedCopy, theirs: unknown): SyncMessage {
  const version = readVersion(theirs) ?? {};
  if (missing(copy.compacted, version).length > 0) return { kind: 'whole', state: copy.state };
  return {
    kind: 'changes',
    changes: copy.log.filter(({ at }) => at.seq > heldFrom(version, at.phone)),
  };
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

/**
 * Those of `changes` a copy at `version` takes: each the next of its phone's. It leaves out one it
 * holds, one whose earlier changes haven't arrived, and anything it can't read.
 */
function nextChanges(version: Version, changes: readonly unknown[]): readonly Change[] {
  const held = new Map(Object.entries(version));
  return changes.flatMap((value) => {
    const change = changeSchema.safeParse(value).data;
    if (change === undefined) return [];
    const { phone, seq } = change.at;
    if (seq !== (held.get(phone) ?? 0) + 1) return [];
    held.set(phone, seq);
    return [change];
  });
}

function receiveChanges(copy: SharedCopy, changes: readonly unknown[]): SharedCopy {
  const taken = nextChanges(copy.state.version, changes);
  if (taken.length === 0) return copy;
  return {
    ...copy,
    state: mergeStates([copy.state, ...taken.flatMap(statesOf)]),
    log: [...copy.log, ...taken],
  };
}

/**
 * `copy` once it has merged another's whole state. Where that held a phone's changes this copy
 * lacked, its log can no longer send that phone's changes one by one, so it drops them.
 */
function receiveWhole(copy: SharedCopy, whole: State): SharedCopy {
  const state = mergeStates([copy.state, whole]);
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

/** `copy` without its log, to save space. It sends its whole state from then on. */
export function compact({ state }: SharedCopy): SharedCopy {
  return { state, log: [], compacted: state.version };
}
