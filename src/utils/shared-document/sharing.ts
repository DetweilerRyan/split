import { heldText } from './held';

// What keeps a reader's results stable. A document is read anew after each change, and most of
// what it shows holds the same as before. `kept` gives the earlier object for each part that does,
// so a screen can tell what changed by identity, and `freezer` makes what's given unchangeable.

/** `next`, or `before` when it lists the same rows, so a list that didn't change stays the same. */
export function keptList<T>(before: readonly T[] | undefined, next: readonly T[]): readonly T[] {
  if (before?.length !== next.length) return next;
  // Each place is compared, a gap too, which `every` would pass over.
  for (let index = 0; index < next.length; index += 1) {
    if (index in before !== index in next || !Object.is(before[index], next[index])) return next;
  }
  return before;
}

/** Whether `key` names a place in a list: a whole number, written the one way a list writes it. */
function isPlace(key: string): boolean {
  const place = Number(key);
  // A list's last place is two short of 2 to the 32nd: a key past it is a key like any other.
  return Number.isInteger(place) && place >= 0 && place < 2 ** 32 - 1 && String(place) === key;
}

/**
 * Whether `value` is a plain list, all of which its items say. Not a class's, one with no
 * prototype, or one that carries more than its items, as a pattern's match carries where it was
 * found: a copy made item by item would lose that.
 */
function isList(value: unknown): value is readonly unknown[] {
  if (!Array.isArray(value) || Object.getPrototypeOf(value) !== Array.prototype) return false;
  const keys = Object.keys(value);
  // Its own keys are `length`, which isn't listed, and its items' places. Those list first, so
  // the last key listed is a place unless the list carries something more.
  return Reflect.ownKeys(value).length === keys.length + 1 && isPlace(keys.at(-1) ?? '0');
}

/**
 * Whether `value` is a plain object, all of which its own enumerable text keys and their values
 * say: as a literal or a parsed value is. Not a class's, one with no prototype, or one with a
 * symbol key, a hidden key, a getter or a setter, since a copy made key by key would lose what makes it so.
 */
function isPlain(value: unknown): value is Readonly<Record<string, unknown>> {
  if (typeof value !== 'object' || value === null) return false;
  if (Object.getPrototypeOf(value) !== Object.prototype) return false;
  const keys = Object.keys(value);
  return (
    Reflect.ownKeys(value).length === keys.length &&
    // Each key holds a value: one with a getter or a setter has none of its own.
    keys.every((key) => Object.hasOwn(Object.getOwnPropertyDescriptor(value, key) ?? {}, 'value'))
  );
}

/**
 * What tells `item` from the others in its list, when it's an object with one of its own: a text
 * or number `id`, or a `key` of text, a number, true or false, as a map's entry has.
 */
function idOf(item: unknown): string | number | undefined {
  if (typeof item !== 'object' || item === null) return undefined;
  if (Object.hasOwn(item, 'id')) {
    const id: unknown = Reflect.get(item, 'id');
    return typeof id === 'string' || typeof id === 'number' ? id : undefined;
  }
  if (!Object.hasOwn(item, 'key')) return undefined;
  const key: unknown = Reflect.get(item, 'key');
  const isKey = typeof key === 'string' || typeof key === 'number' || typeof key === 'boolean';
  // Marked, and written as JSON, so `1` and `'1'` are two keys. An id that is that very text
  // would match one, and the list then holds two alike and is matched by place.
  return isKey ? `key ${JSON.stringify(key)}` : undefined;
}

/** Each of `list`'s items by its id, or null unless every item has one and no two share one. */
function byId(list: readonly unknown[]): ReadonlyMap<string | number | undefined, unknown> | null {
  // `Array.from`, since `map` would pass over a gap, which has no id either.
  const found = new Map(Array.from(list, (item) => [idOf(item), item] as const));
  return found.size === list.length && !found.has(undefined) ? found : null;
}

/** Whether every item of `list` has an id, and no two share one. */
function hasIds(list: readonly unknown[]): boolean {
  return byId(list) !== null;
}

/**
 * Whether two values are one date or time. The earlier is then kept, though it's another object:
 * a copy read from storage, or sent whole, makes each anew.
 */
function isSameHeld(before: unknown, next: unknown): boolean {
  const held = heldText(next);
  return held !== null && held === heldText(before);
}

/** `next`, a list, built from as much of `before` as holds the same. */
function sharingItems(before: readonly unknown[], next: readonly unknown[]): unknown {
  // Items that each have an id are matched by it, so one that moved is still found: when an
  // item is removed, or added before the end, those after it are matched with themselves.
  const known = hasIds(next) ? byId(before) : null;
  const items = next.map((each, index) => {
    return sharing(known === null ? before[index] : known.get(idOf(each)), each);
  });
  const list = keptList(before, items);
  // With nothing of `before` in it, `next` itself is given, and not a copy of it.
  return list === before ? before : keptList(next, items);
}

/**
 * `next`, built from as much of `before` as holds the same: `before` itself when all of it does,
 * and otherwise each list or plain object inside that does. Two values hold the same when they're
 * identical, or are lists or plain objects whose parts hold the same. So what shows the same stays
 * the same object, however the copy it was read from was made.
 */
function sharing(before: unknown, next: unknown): unknown {
  if (Object.is(before, next)) return before;
  if (isList(before) && isList(next)) return sharingItems(before, next);
  if (isPlain(before) && isPlain(next)) return sharingParts(before, next);
  return isSameHeld(before, next) ? before : next;
}

/** `next`, a plain object, built from as much of `before` as holds the same. */
function sharingParts(
  before: Readonly<Record<string, unknown>>,
  next: Readonly<Record<string, unknown>>,
): unknown {
  const parts = Object.entries(next).map(([key, each]) => {
    return [key, sharing(Object.hasOwn(before, key) ? before[key] : undefined, each)] as const;
  });
  // The same keys in the same order, each holding the same: a read of `before` then can't be
  // told from one of `next`, even by one that lists its keys.
  const keys = Object.keys(before);
  const isKept =
    parts.length === keys.length &&
    parts.every(([key, each], index) => keys[index] === key && Object.is(before[key], each));
  if (isKept) return before;
  // With nothing of `before` in it, `next` itself is given, and not a copy of it: an object
  // `next` holds in two places then stays one object.
  const isNew = parts.every(([key, each]) => Object.is(next[key], each));
  return isNew ? next : Object.fromEntries(parts);
}

/** `next`, sharing what it can with `before`: `sharing`, with `next`'s type kept. */
export function kept<T>(before: T | undefined, next: T): T {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- `sharing` gives `next`, `before`, or an object built with `next`'s keys from parts that hold what `next`'s do. Each holds what `next` holds, which no type can say.
  return sharing(before, next) as T;
}

/**
 * What freezes all of a value: each plain list and plain object in it, at any depth, so nothing
 * a reader gives can be changed. Readers share what they give, and a change to it would show to
 * them all. It remembers what it froze, so a part given again isn't gone through again. A value
 * that isn't plain, such as a date, is left as it is.
 */
export function freezer(): <T>(value: T) => T {
  const done = new WeakSet<object>();

  function freeze(value: unknown): void {
    if (typeof value !== 'object' || value === null || done.has(value)) return;
    if (!isList(value) && !isPlain(value)) return;
    // Before its parts, so a value that holds itself ends.
    done.add(value);
    for (const part of Object.values(value)) freeze(part);
    Object.freeze(value);
  }

  return (value) => {
    freeze(value);
    return value;
  };
}
