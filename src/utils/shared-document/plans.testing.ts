import fc from 'fast-check';

import type { Change, Path } from './write';

// What the phones do in each run of a merge test: which edits each makes, and how they sync.

/** The item of `list` at `index`, which must be there. */
export function at<T>(list: readonly T[], index: number): T {
  const found = list[index];
  if (found === undefined) throw new Error(`There is nothing at ${String(index)}.`);
  return found;
}

/** Copy 0 is the server, which only relays; the rest are phones. */
export const NAMES = ['server', 'phone-a', 'phone-b', 'phone-c'] as const;
export const PHONES = [1, 2, 3] as const;
const PICKS = 12;

export type Fault = 'none' | 'twice' | 'cut' | 'shuffled';
export type Step =
  | {
      readonly kind: 'edit';
      readonly phone: number;
      readonly which: number;
      readonly picks: readonly number[];
    }
  /** Copy `to` asks copy `from` for what it lacks. */
  | {
      readonly kind: 'sync';
      readonly to: number;
      readonly from: number;
      readonly fault: Fault;
      readonly seed: number;
    }
  | { readonly kind: 'compact'; readonly copy: number }
  /** The phone reloads, its last `lost` saves having failed, and writes under a new id. */
  | { readonly kind: 'reload'; readonly phone: number; readonly lost: number };

const copyIndex = fc.nat({ max: NAMES.length - 1 });
const phoneIndex = fc.constantFrom(...PHONES);
// Half of an edit's picks are the first or second option. Phones then often edit the same rows at
// once, however many rows a run has added.
const picks = fc.array(fc.oneof(fc.nat({ max: 1 }), fc.nat({ max: 999 })), {
  minLength: PICKS,
  maxLength: PICKS,
});
const editStep = fc.record({
  kind: fc.constant('edit' as const),
  phone: phoneIndex,
  which: fc.nat({ max: 999 }),
  picks,
});
const syncStep = fc
  .record({
    to: copyIndex,
    offset: fc.integer({ min: 1, max: NAMES.length - 1 }),
    fault: fc.oneof(
      { arbitrary: fc.constant<Fault>('none'), weight: 3 },
      fc.constantFrom<Fault>('twice', 'cut', 'shuffled'),
    ),
    seed: fc.nat(),
  })
  .map(({ to, offset, fault, seed }) => ({
    kind: 'sync' as const,
    to,
    from: (to + offset) % NAMES.length,
    fault,
    seed,
  }));
const compactStep = fc.record({ kind: fc.constant('compact' as const), copy: copyIndex });
const reloadStep = fc.record({
  kind: fc.constant('reload' as const),
  phone: phoneIndex,
  lost: fc.nat({ max: 4 }),
});

/**
 * A round: each phone makes a few edits without hearing the others, then some copies sync. Edits
 * made in one round race, which a random walk of steps rarely makes happen. Most of a round's edits
 * are of two kinds it draws, and share their first few picks with it. So phones often change the
 * same rows at once, however many kinds of edit and rows there are.
 */
const round: fc.Arbitrary<readonly Step[]> = fc
  .record({
    about: fc.tuple(fc.nat({ max: 999 }), fc.nat({ max: 999 })),
    shared: picks,
    bursts: fc.tuple(
      ...PHONES.map(() =>
        fc.array(fc.tuple(editStep, fc.nat({ max: 4 })), { minLength: 1, maxLength: 4 }),
      ),
    ),
    syncs: fc.array(syncStep, { maxLength: 6 }),
    compacted: fc.array(compactStep, { maxLength: 1 }),
    reloaded: fc.array(reloadStep, { maxLength: 1 }),
  })
  .map(({ about, shared, bursts, syncs, compacted, reloaded }) => [
    ...bursts.flatMap((burst, index) =>
      burst.map(([each, follows]) => ({
        ...each,
        phone: index + 1,
        picks: [...shared.slice(0, follows), ...each.picks.slice(follows)],
        // A third keep a kind of their own. It's read from the rest of the number, not from the
        // number itself: a multiple of 3 would only ever reach a third of 3, 6 or 9 kinds.
        which: each.which % 3 === 0 ? Math.floor(each.which / 3) : at(about, each.which % 2),
      })),
    ),
    ...syncs,
    ...compacted,
    ...reloaded,
  ]);
const walk: fc.Arbitrary<readonly Step[]> = fc.array(
  fc.oneof(
    { arbitrary: editStep, weight: 5 },
    { arbitrary: syncStep, weight: 3 },
    compactStep,
    reloadStep,
  ),
  { maxLength: 40 },
);
const steps: fc.Arbitrary<readonly Step[]> = fc.oneof(
  {
    arbitrary: fc.array(round, { minLength: 2, maxLength: 5 }).map((rounds) => rounds.flat()),
    weight: 3,
  },
  { arbitrary: walk, weight: 1 },
);

/** What a run does. One in five starts with no rows, so phones race to add the first ones. */
export type Plan = { readonly startsEmpty: boolean; readonly steps: readonly Step[] };
export const plans: fc.Arbitrary<Plan> = fc.record({
  startsEmpty: fc.nat({ max: 4 }).map((drawn) => drawn === 4),
  steps,
});

/** What a broken or hostile phone might write in place of a value. */
const junk = fc.oneof(
  fc.jsonValue({ maxDepth: 2 }),
  fc.constantFrom('', ' ', null, -1, 1e308, {}, [], '__proto__', 'constructor', '9999-99-99'),
);

/** Which values `spoiled` replaces, one in four, and what with. */
export const junks = fc.array(fc.tuple(fc.nat({ max: 3 }), junk), { minLength: 23, maxLength: 23 });

/** `change` as a broken or hostile phone might send it: some of what it writes is junk. */
export function spoiled(
  change: Change,
  drawn: readonly (readonly [number, unknown])[],
  from: number,
) {
  let next = from;
  function spoil(value: unknown): unknown {
    const [chance, instead] = at(drawn, next % drawn.length);
    next += 1;
    return chance === 0 ? instead : value;
  }
  /** `path` with the key of the entry it ends at spoiled. */
  function spoilKey(path: Path): unknown {
    const last = path.at(-1);
    return typeof last === 'object' ? [...path.slice(0, -1), [spoil(last[0])]] : path;
  }
  return {
    ...change,
    writes: change.writes.map((write) => ({
      ...write,
      ...(write.kind === 'set' ? { value: spoil(write.value) } : {}),
      ...(write.kind === 'add' ? { path: spoilKey(write.path) } : {}),
    })),
  };
}
