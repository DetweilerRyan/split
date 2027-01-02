// Which items a list shows: plain logic over what it's given and whether the page is at rest, with no
// DOM and no React. ../useDeferredUntilRest.ts makes what's due show in a transition.

/** What a list is given, each told apart by its `id`. */
type Identified = { readonly id: string };

/**
 * The items a list is to show next: the `newest`, once the page is `atRest`, and until then those
 * it has `listed` already. So a change React hasn't started to draw, as while another plays, waits
 * too once a finger lands, and someone added and then removed meanwhile never shows.
 *
 * Only a change to which items are listed, or to their order, is one: what an item says isn't.
 * Returns `due`, the items due before, when nothing changes.
 */
export function nextDue<Item extends Identified>(
  due: readonly Item[],
  now: {
    readonly newest: readonly Item[];
    readonly atRest: boolean;
    readonly listed: readonly Item[];
  },
): readonly Item[] {
  if (!now.atRest || sameItems(now.listed, now.newest)) return now.listed;
  return sameItems(due, now.newest) ? due : now.newest;
}

/**
 * Whether `a` and `b` list the same items in the same order. It's the one place that compares who
 * was listed with who is, so a change that says what the person did could take its place.
 */
function sameItems(a: readonly Identified[], b: readonly Identified[]): boolean {
  return a.length === b.length && a.every(({ id }, index) => id === b[index]?.id);
}

/**
 * The items `listed`, each saying what it says in `newest`, or, once it's gone from there, what it
 * last `said`. Returns `said` itself when nothing changes.
 */
export function asLastSaid<Item extends Identified>(
  listed: readonly Item[],
  { newest, said }: { readonly newest: readonly Item[]; readonly said: readonly Item[] },
): readonly Item[] {
  // The newest come last, so they win.
  const latest = new Map([...said, ...newest].map((item) => [item.id, item]));
  const shown = listed.map((item) => latest.get(item.id) ?? item);
  const same = shown.length === said.length && shown.every((item, index) => item === said[index]);
  return same ? said : shown;
}
