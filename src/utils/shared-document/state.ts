import { z } from 'zod';

import {
  type Cell,
  type Replacing,
  cellSchema,
  changeKey,
  hasHeard,
  isCoherent,
  joinCells,
  notReplacedBy,
  replacedIn,
  sawIn,
} from './cell';
import {
  type Stamp,
  changeOf,
  compareOwn,
  compareStamps,
  earlier,
  stampOf,
  stampSchema,
} from './stamp';
import { type Version, mergeVersions, versionSchema } from './version';
import { type Change, type Path, type Write, DEEPEST_PATH, idSchema, nameSchema } from './write';

// What a copy knows, and how two copies' knowledge merges. A document is a tree of nodes. Each
// node can hold a value, named parts and entries, and each of those merges on its own, by one of
// two rules: a write stays until one that had heard it replaces it, or the earliest wins. Each
// rule gives one answer in any order and grouping, and so does all of it. Nothing here knows what
// a document is meant to hold: what describes one reads the node it names, and leaves the rest.

/** The layout of a stored document. Raise it when an older app would misread a new one. */
const FORMAT = 5;

/** Where an entry is in a list: the entry it was put after, or null for the start. */
export type Place = { readonly after: string | null; readonly at: Stamp };

/** One entry of a list, a set or a map. */
export type Entry = {
  /** Its first place in a list, which wins and never changes. */
  readonly placed?: Place | undefined;
  /** Whether it's in: each write of true or false that none has replaced. */
  readonly here?: Cell | undefined;
  /** What it holds. */
  readonly node?: Node | undefined;
};

/** One part of a document, as stored. */
export type Node = {
  /** A value: its writes that none has replaced. */
  readonly cell?: Cell | undefined;
  /** A record's parts, by name. */
  readonly parts?: Readonly<Record<string, Node>> | undefined;
  /** A list's, a set's or a map's entries, each under its `entryKey`. */
  readonly entries?: Readonly<Record<string, Entry>> | undefined;
};

// The prefix keeps an entry whose key is `__proto__` an ordinary key.
const ENTRY_PREFIX = 'id:';
const entryKeySchema = z
  .string()
  .startsWith(ENTRY_PREFIX)
  .refine((key) => idSchema.safeParse(key.slice(ENTRY_PREFIX.length)).success);

export function entryKey(id: string): string {
  return `${ENTRY_PREFIX}${id}`;
}

export function entryId(key: string): string {
  return key.slice(ENTRY_PREFIX.length);
}

function isFilled(held: object): boolean {
  return Object.keys(held).length > 0;
}

const placeSchema = z.strictObject({ after: idSchema.nullable(), at: stampSchema }).readonly();

/**
 * A node with at most `depth` steps beneath it. The limit is built in, not checked after, so a
 * state nested deeper than any path reaches is refused before anything walks it. Each node but the
 * document's own holds something, so equal copies are stored alike.
 */
function nodeSchemaTo(depth: number): z.ZodType<Node> {
  if (depth === 0) return z.strictObject({ cell: cellSchema.optional() }).readonly();
  const inside = nodeSchemaTo(depth - 1).refine(isFilled);
  const entry = z
    .strictObject({
      placed: placeSchema.optional(),
      here: cellSchema.optional(),
      node: inside.optional(),
    })
    .readonly()
    .refine(isFilled);
  return z
    .strictObject({
      cell: cellSchema.optional(),
      parts: z.record(nameSchema, inside).readonly().refine(isFilled).optional(),
      entries: z.record(entryKeySchema, entry).readonly().refine(isFilled).optional(),
    })
    .readonly();
}

export const stateSchema = z
  .strictObject({
    format: z.literal(FORMAT),
    version: versionSchema,
    root: nodeSchemaTo(DEEPEST_PATH),
  })
  .readonly();
export type State = z.infer<typeof stateSchema>;

export const EMPTY_STATE: State = { format: FORMAT, version: {}, root: {} };

type Held<T> = Readonly<Record<string, T>>;

/** `held`'s entry at `key`, if it has one of its own, so `constructor` isn't found by accident. */
export function entryAt<T>(held: Held<T> | undefined, key: string): T | undefined {
  return held !== undefined && Object.hasOwn(held, key) ? held[key] : undefined;
}

/** Every cell at or beneath `node`: each value's, and each entry's of whether it's in. */
function cellsIn(node: Node): readonly Cell[] {
  return [
    ...(node.cell === undefined ? [] : [node.cell]),
    ...Object.values(node.parts ?? {}).flatMap(cellsIn),
    ...Object.values(node.entries ?? {}).flatMap(cellsOf),
  ];
}

/** Every cell of `entry`, and of all it holds. */
function cellsOf(entry: Entry): readonly Cell[] {
  return [
    ...(entry.here === undefined ? [] : [entry.here]),
    ...(entry.node === undefined ? [] : cellsIn(entry.node)),
  ];
}

/** Every place at or beneath `node`. */
function placesIn(node: Node): readonly Place[] {
  return [
    ...Object.values(node.parts ?? {}).flatMap(placesIn),
    ...Object.values(node.entries ?? {}).flatMap((entry) => [
      ...(entry.placed === undefined ? [] : [entry.placed]),
      ...(entry.node === undefined ? [] : placesIn(entry.node)),
    ]),
  ];
}

/**
 * A state as another copy sent or stored it. It refuses one no copy could hold, such as a write
 * from a change its version doesn't count. Merged in, that would leave copies different for good,
 * or a value nobody could change again.
 */
export const receivedStateSchema = stateSchema.refine(
  ({ root, version }) =>
    cellsIn(root).every((cell) => isCoherent(cell, version)) &&
    placesIn(root).every((place) => hasHeard(version, place)),
);

/**
 * Every record's entries in one, with those that share a key merged, all at once, by `merge`. An
 * entry only one record holds stays the same object, so a reader can tell it didn't change, and
 * costs one step: most of a large document is in one record of the two an edit merges.
 */
function mergeHeld<T>(records: readonly Held<T>[], merge: (entries: readonly T[]) => T): Held<T> {
  const merged = new Map<string, T>();
  // oxlint-disable-next-line readonly/types -- each list is added to in place, so thousands of records that share a key cost thousands of steps.
  const shared = new Map<string, T[]>();
  for (const record of records) {
    for (const [key, entry] of Object.entries(record)) {
      const first = merged.get(key);
      const more = shared.get(key);
      if (first === undefined) merged.set(key, entry);
      else if (more === undefined) shared.set(key, [first, entry]);
      else more.push(entry);
    }
  }
  for (const [key, entries] of shared) merged.set(key, merge(entries));
  return Object.fromEntries(merged);
}

/** Those of `values` that are there. */
function found<T>(values: readonly (T | undefined)[]): readonly T[] {
  return values.filter((value) => value !== undefined);
}

/** `merge` of those of `values` that are there: undefined for none, and the one itself for one. */
function joined<T>(
  values: readonly (T | undefined)[],
  merge: (all: readonly T[]) => T,
): T | undefined {
  const [first, ...rest] = found(values);
  if (first === undefined) return undefined;
  return rest.length === 0 ? first : merge([first, ...rest]);
}

/** `held` without the keys that hold nothing, so a part that's absent is never stored as empty. */
function filled<T extends object>(held: T): T {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- the same keys, less those with no value, each of which the type allows to be left out.
  return Object.fromEntries(Object.entries(held).filter(([, each]) => each !== undefined)) as T;
}

function joinEntries(entries: readonly Entry[]): Entry {
  return filled({
    placed: joined(
      entries.map(({ placed }) => placed),
      (places) => places.reduce(earlier),
    ),
    here: joined(
      entries.map(({ here }) => here),
      joinCells,
    ),
    node: joined(
      entries.map(({ node }) => node),
      joinNodes,
    ),
  });
}

/** Everything any of `nodes` holds, as one. */
function joinNodes(nodes: readonly Node[]): Node {
  return filled({
    cell: joined(
      nodes.map(({ cell }) => cell),
      joinCells,
    ),
    parts: joined(
      nodes.map(({ parts }) => parts),
      (all) => mergeHeld(all, joinNodes),
    ),
    entries: joined(
      nodes.map(({ entries }) => entries),
      (all) => mergeHeld(all, joinEntries),
    ),
  });
}

/** What `change` makes of a cell, or of a place where there's none yet. */
type CellChange = (cell: Cell) => Cell;

/** `cell` as `change` leaves it: undefined when it leaves no write, and `cell` itself when all. */
function changedCell(cell: Cell | undefined, change: CellChange): Cell | undefined {
  if (cell === undefined) return undefined;
  const left = change(cell);
  return left.length === 0 ? undefined : left;
}

/**
 * `held` with each entry as `change` leaves it, less those it leaves nothing of: undefined when
 * that's all of them, and `held` itself when none changed.
 */
function changedHeld<T>(
  held: Held<T> | undefined,
  change: (entry: T, key: string) => T | undefined,
): Held<T> | undefined {
  if (held === undefined) return undefined;
  const changed = Object.entries(held).map(([key, entry]) => [key, change(entry, key)] as const);
  if (changed.every(([key, entry]) => entry === held[key])) return held;
  const left = changed.flatMap(([key, entry]) =>
    entry === undefined ? [] : [[key, entry] as const],
  );
  return left.length === 0 ? undefined : Object.fromEntries(left);
}

/** `was` with these parts in place of its own: `was` itself when they're its own, undefined when none holds anything. */
function nodeWith(was: Node, now: Node): Node | undefined {
  if (now.cell === was.cell && now.parts === was.parts && now.entries === was.entries) return was;
  const left = filled(now);
  return isFilled(left) ? left : undefined;
}

function entryWith(was: Entry, now: Entry): Entry | undefined {
  if (now.placed === was.placed && now.here === was.here && now.node === was.node) return was;
  const left = filled(now);
  return isFilled(left) ? left : undefined;
}

/**
 * `mine` less the writes a copy at `version`, which holds `theirs` in the same place, has
 * replaced: those it has heard and no longer holds. A place is never replaced.
 */
function lessNode(mine: Node, theirs: Node | undefined, version: Version): Node | undefined {
  function less(cell: Cell | undefined, other: Cell | undefined) {
    return changedCell(cell, (own) => notReplacedBy(own, version, other ?? []));
  }
  return nodeWith(mine, {
    cell: less(mine.cell, theirs?.cell),
    parts: changedHeld(mine.parts, (part, name) =>
      lessNode(part, entryAt(theirs?.parts, name), version),
    ),
    entries: changedHeld(mine.entries, (entry, key) => {
      const other = entryAt(theirs?.entries, key);
      return entryWith(entry, {
        placed: entry.placed,
        here: less(entry.here, other?.here),
        node: entry.node === undefined ? undefined : lessNode(entry.node, other?.node, version),
      });
    }),
  });
}

/** What two copies know, as one. Each drops the writes the other has heard and since replaced. */
export function mergeStates(a: State, b: State): State {
  return {
    format: FORMAT,
    version: mergeVersions([a.version, b.version]),
    root: joinNodes([
      lessNode(a.root, b.root, b.version) ?? {},
      lessNode(b.root, a.root, a.version) ?? {},
    ]),
  };
}

/**
 * What an entry's writes of in or out replace beneath it: every write its phone had heard there,
 * and each of the phone's own made before.
 */
type Cover = { readonly saw: Version; readonly own: ReadonlyMap<string, Stamp> };
const NO_COVER: Cover = { saw: {}, own: new Map() };

function isCovered({ saw, own }: Cover, written: { readonly at: Stamp }): boolean {
  if (hasHeard(saw, written)) return true;
  const before = own.get(changeOf(written.at).phone);
  return before !== undefined && compareOwn(written.at, before) < 0;
}

/**
 * `cover`, and what the changes among `changes` that say whether an entry is in replace beneath
 * it. `cover` itself when none of them wrote here.
 */
function coverWith(
  cover: Cover,
  here: Cell | undefined,
  changes: ReadonlyMap<string, Replacing>,
): Cover {
  const saws: Version[] = [];
  const own = new Map(cover.own);
  for (const { at } of here ?? []) {
    const { phone, seq } = changeOf(at);
    const change = changes.get(changeKey({ phone, seq }));
    if (change === undefined) continue;
    saws.push(change.saw);
    const known = own.get(phone);
    if (known === undefined || compareOwn(at, known) > 0) own.set(phone, at);
  }
  return saws.length === 0 ? cover : { saw: mergeVersions([cover.saw, ...saws]), own };
}

/**
 * `node` once each of `changes` has replaced what it saw, and `cover` all that an entry above was
 * added or removed over. `node` holds what the changes wrote too.
 */
function replacedNode(
  node: Node,
  changes: ReadonlyMap<string, Replacing>,
  cover: Cover,
): Node | undefined {
  function replaced(cell: Cell | undefined) {
    return changedCell(cell, (own) => {
      const kept = replacedIn(own, changes);
      if (cover === NO_COVER) return kept;
      const left = kept.filter((written) => !isCovered(cover, written));
      return left.length === kept.length ? kept : left;
    });
  }
  return nodeWith(node, {
    cell: replaced(node.cell),
    parts: changedHeld(node.parts, (part) => replacedNode(part, changes, cover)),
    entries: changedHeld(node.entries, (entry) => {
      // Read before the entry's own writes are replaced: one of these changes may have replaced
      // another's, and what that one saw is replaced all the same.
      const beneath = coverWith(cover, entry.here, changes);
      return entryWith(entry, {
        placed: entry.placed,
        here: replaced(entry.here),
        node: entry.node === undefined ? undefined : replacedNode(entry.node, changes, beneath),
      });
    }),
  });
}

/** The node that holds only `inside`, at the end of `path`. */
function nodeHolding(path: Path, inside: Node): Node {
  return path.reduceRight<Node>(
    (held, step) =>
      typeof step === 'string'
        ? { parts: { [step]: held } }
        : { entries: { [entryKey(step[0])]: { node: held } } },
    inside,
  );
}

/** What one write says, and nothing else. */
function nodeOfWrite(write: Write, at: Stamp): Node {
  if (write.kind === 'set') return nodeHolding(write.path, { cell: [{ value: write.value, at }] });
  const last = write.path.at(-1);
  // A write's schema refuses a path that doesn't end at an entry.
  if (typeof last !== 'object') return {};
  const entry: Entry =
    write.kind === 'add'
      ? filled({
          placed: write.after === undefined ? undefined : { after: write.after, at },
          here: [{ value: true, at }],
        })
      : { here: [{ value: false, at }] };
  return nodeHolding(write.path.slice(0, -1), { entries: { [entryKey(last[0])]: entry } });
}

/** `state` once `changes` have been made to it. It must have heard all that each says it saw. */
export function applyChanges(state: State, changes: readonly Change[]): State {
  const byKey = new Map(changes.map((change) => [changeKey(change.at), change]));
  const written = changes.flatMap(({ at, writes }) =>
    writes.map((write, index) => nodeOfWrite(write, stampOf(at, index))),
  );
  return {
    format: FORMAT,
    version: mergeVersions([state.version, ...changes.map(({ at }) => ({ [at.phone]: at.seq }))]),
    root: replacedNode(joinNodes([state.root, ...written]), byKey, NO_COVER) ?? {},
  };
}

/** The node at `path` beneath `node`, or undefined when nothing is stored there. */
export function nodeAt(node: Node, path: Path): Node | undefined {
  let at: Node | undefined = node;
  for (const step of path) {
    if (at === undefined) return undefined;
    at =
      typeof step === 'string'
        ? entryAt(at.parts, step)
        : entryAt(at.entries, entryKey(step[0]))?.node;
  }
  return at;
}

/** The entry `path` ends at, or undefined when nothing is stored there or it ends elsewhere. */
function entryEnding(node: Node, path: Path): Entry | undefined {
  const last = path.at(-1);
  if (typeof last !== 'object') return undefined;
  return entryAt(nodeAt(node, path.slice(0, -1))?.entries, entryKey(last[0]));
}

/** The cells of `state` that `write` writes over. */
function cellsUnder({ root }: State, write: Write): readonly Cell[] {
  if (write.kind === 'set') {
    const cell = nodeAt(root, write.path)?.cell;
    return cell === undefined ? [] : [cell];
  }
  const entry = entryEnding(root, write.path);
  return entry === undefined ? [] : cellsOf(entry);
}

/** For each entry `path` passes through or ends at, each write that says whether it's in. */
function hereOn(root: Node, path: Path): readonly Stamp[] {
  const stamps: Stamp[] = [];
  let at: Node | undefined = root;
  for (const step of path) {
    if (at === undefined) break;
    if (typeof step === 'string') {
      at = entryAt(at.parts, step);
    } else {
      const entry: Entry | undefined = entryAt(at.entries, entryKey(step[0]));
      stamps.push(...(entry?.here ?? []).map((held) => held.at));
      at = entry?.node;
    }
  }
  return stamps;
}

/** The write that placed the entry `write` puts its own after, when it names one that has a place. */
function placedBefore(root: Node, write: Write): readonly Stamp[] {
  if (write.kind !== 'add' || typeof write.after !== 'string') return [];
  const entries = nodeAt(root, write.path.slice(0, -1))?.entries;
  const before = entryAt(entries, entryKey(write.after))?.placed;
  return before === undefined ? [] : [before.at];
}

/**
 * What `writes` replace when `phone` makes them to `state`, and what they wait for besides:
 *
 * - A write inside an entry names who last put the entry in or took it out, so no copy takes the
 *   write before that. Otherwise a value a removal replaced could sit beside one written after, on
 *   a copy the removal hasn't reached.
 * - A write that puts an entry after another names who placed that one, so no copy holds the entry
 *   without the one before it. A list then never has an honest entry it can't place.
 */
export function sawBy(state: State, phone: string, writes: readonly Write[]): Version {
  return sawIn(
    writes.flatMap((write) => cellsUnder(state, write)),
    phone,
    [
      // The one place first, so it's always named: an item then never waits on the limit.
      ...writes.flatMap((write) => placedBefore(state.root, write)),
      // Then each entry's word, last in stamp order first. Past the limit, the first of them are
      // left out, and the change can be taken before those.
      ...writes
        .flatMap((write) => hereOn(state.root, write.path))
        .toSorted((a, b) => compareStamps(b, a)),
    ],
  );
}
