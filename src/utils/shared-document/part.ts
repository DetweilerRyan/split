import { type SharedCopy, record } from './copy';
import { freezer, kept } from './sharing';
import type { Node } from './state';
import { type Path, type Write, DEEPEST_PATH } from './write';

// What every part of a description is: something that reads the node stored where it sits, gives
// the actions that write there, and can fill a new one. A part knows nothing of where it sits. Its
// parent hands it a place each time, so one part can go anywhere, in any number of descriptions.

/** Writes a phone makes together. */
export type Writes = readonly Write[];

/** Where a part is being written. */
export type Cursor = {
  readonly path: Path;
  /** The node stored there, if any. */
  readonly node: Node | undefined;
  /** Whether every entry from the document down to here is in. Beneath one that isn't, every action refuses. */
  readonly isIn: boolean;
};

/**
 * What each part made of each stored thing it read. One for every reader and action: what a part
 * makes of a stored thing depends on nothing else, so all can share it. Both keys are held weakly.
 */
const read = new WeakMap<object, WeakMap<object, unknown>>();
/** Everything given out is frozen, since all who read share it. */
const freeze = freezer();

/**
 * What `part` made of `stored`, or `make`'s answer the first time, frozen. A stored thing that
 * didn't change is the same object as before, so it's read once.
 *
 * A part may keep answers of two types under its one key, as a list does: the list by its node,
 * and each item by its entry. That's safe because no stored object is both a node and an entry.
 */
export function remembered<T>(part: object, stored: object | undefined, make: () => T): T {
  if (stored === undefined) return freeze(make());
  const seen = read.get(part) ?? new WeakMap<object, unknown>();
  read.set(part, seen);
  if (!seen.has(stored)) seen.set(stored, freeze(make()));
  // oxlint-disable-next-line typescript/consistent-type-assertions -- one map holds every part's answers, so its type can't say whose is whose. Only this function fills it, with `make`'s answer under `part`.
  return seen.get(stored) as T;
}

/** Where a new part is filled: its path, and what's stored there already. */
export type Seat = Pick<Cursor, 'path' | 'node'>;

/** What a part does, given a place. */
export type Core<Shown, Handle, Initial> = {
  /** What the node shows. */
  readonly read: (node: Node | undefined) => Shown;
  /** The actions that write at the cursor, each giving writes, or null when it refuses. */
  readonly handle: (cursor: Cursor) => Handle;
  /**
   * The writes that fill a new one at the seat from `initial`, or null when it can't be. The seat
   * has what's stored there already: an entry put back keeps the places its lists gave before.
   */
  // oxlint-disable-next-line typescript/method-signature-style -- a method, so that a part of any kind can be held as a part of an unknown one: a property's parameter would refuse it.
  init(seat: Seat, initial: Initial): Writes | null;
};

export const core: unique symbol = Symbol('core');

/** Actions a caller adds to a part. Each gives the writes it makes, or null when it refuses. */
export type Acts = Readonly<Record<string, (...args: readonly never[]) => Writes | null>>;

/** A part's actions as a caller outside uses them: each gives the copy once it's made, or null. */
export type Recorded<Handle> = {
  readonly [Name in keyof Handle]: Handle[Name] extends (...args: infer Args) => infer Result
    ? (
        ...args: Args
      ) => readonly [Result] extends readonly [Writes | null] ? SharedCopy | null : Recorded<Result>
    : Recorded<Handle[Name]>;
};

/** One part of a description. Compose them as zod's schemas compose. */
export type Part<Shown, Handle, Initial> = {
  readonly [core]: Core<Shown, Handle, Initial>;
  /**
   * This part, giving what `pick` makes of what it gave. `pick` must give the same answer for the
   * same input, and read nothing else. Give a tree: no object in two places, and none that holds
   * itself.
   */
  readonly select: <Next>(pick: (shown: Shown) => Next) => Part<Next, Handle, Initial>;
  /**
   * This part, with the actions `make` gives beside its own, or in place of those of the same
   * name. `handle` has the part's actions so far, and `read` gives what it shows now.
   */
  readonly actions: <Custom extends Acts>(
    make: (handle: Handle, read: () => Shown) => Custom,
  ) => Part<Shown, Omit<Handle, keyof Custom> & Custom, Initial>;
  /**
   * What reads one document's copies as they change. What shows the same after a change is the
   * same object as before, and everything it gives is frozen. Make one for each open document.
   */
  readonly reader: () => (copy: SharedCopy) => Shown;
  /** What `copy` shows, read once. */
  readonly read: (copy: SharedCopy) => Shown;
  /** The part's actions on `copy`, as `phone` makes them. */
  readonly on: (copy: SharedCopy, phone: string) => Recorded<Handle>;
};

/** A part of any kind. */
export type AnyPart = Part<unknown, unknown, unknown>;

/** What a part shows. */
export type Infer<Of> = Of extends Part<infer Shown, infer _Handle, infer _Initial> ? Shown : never;
export type HandleOf<Of> =
  Of extends Part<infer _Shown, infer Handle, infer _Initial> ? Handle : never;
export type InitialOf<Of> =
  Of extends Part<infer _Shown, infer _Handle, infer Initial> ? Initial : never;

/** `handle`, with each action recording what it writes to `copy` as `phone`. */
/** Whether `write` is at a place deeper than any copy takes. */
function isTooDeep(write: unknown): boolean {
  if (typeof write !== 'object' || write === null || !('path' in write)) return false;
  return Array.isArray(write.path) && write.path.length > DEEPEST_PATH;
}

function recorded(handle: unknown, copy: SharedCopy, phone: string): unknown {
  if (typeof handle === 'function') {
    return (...args: readonly unknown[]): unknown => {
      const made: unknown = Reflect.apply(handle, undefined, args);
      if (made === null) return null;
      if (!Array.isArray(made)) return recorded(made, copy, phone);
      // A fault in the description, which no value an action is given could mend: say so, where
      // refusing would look like a value the action didn't take.
      if (made.some(isTooDeep)) {
        throw new Error(
          `A description can't hold a part more than ${String(DEEPEST_PATH)} parts and entries deep: no copy takes a write there.`,
        );
      }
      // Nothing to write is nothing made.
      return made.length === 0 ? null : record(copy, phone, made);
    };
  }
  if (typeof handle !== 'object' || handle === null) return handle;
  return Object.fromEntries(
    Object.entries(handle).map(([name, each]) => [name, recorded(each, copy, phone)]),
  );
}

/** The part that `made` describes. */
export function partOf<Shown, Handle, Initial>(
  made: Core<Shown, Handle, Initial>,
): Part<Shown, Handle, Initial> {
  function reader() {
    let last: { readonly root: Node; readonly shown: Shown } | undefined;
    return ({ state: { root } }: SharedCopy): Shown => {
      if (last?.root === root) return last.shown;
      last = { root, shown: freeze(kept(last?.shown, made.read(root))) };
      return last.shown;
    };
  }
  return {
    [core]: made,
    select: (pick) => {
      const picked = {};
      return partOf({
        ...made,
        read: (node) => remembered(picked, node, () => pick(made.read(node))),
      });
    },
    actions: (make) =>
      partOf({
        ...made,
        handle: (cursor) => {
          const handle = made.handle(cursor);
          const custom = make(handle, () => made.read(cursor.node));
          return { ...handle, ...custom };
        },
      }),
    reader,
    read: (copy) => reader()(copy),
    on: (copy, phone) => {
      const handle = made.handle({ path: [], node: copy.state.root, isIn: true });
      // oxlint-disable-next-line typescript/consistent-type-assertions -- `recorded` wraps each action of any handle, however deep, which a mapped type describes and no walk of unknown values can be typed as. part.test.ts checks what a caller is given.
      return recorded(handle, copy, phone) as Recorded<Handle>;
    },
  };
}

/** Every one of `parts`' writes together, or null when any refused. */
export function together(...parts: readonly (Writes | null)[]): Writes | null {
  const made: Write[] = [];
  for (const each of parts) {
    if (each === null) return null;
    made.push(...each);
  }
  return made;
}
