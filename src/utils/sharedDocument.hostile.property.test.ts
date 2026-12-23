import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { type SharedCopy, record } from './_shared-document/copy';
import { saidBy } from './_shared-document/plainDocument.testing';
import type { Path } from './_shared-document/write';
import { compact, emptyCopy, messageFor, receive, versionOf } from './sharedDocument';

// What broken or hostile phones can send: changes stamped and ordered any way, and whole states no
// honest copy would hold. sharedDocument.merge.property.test.ts plays only honest phones, whose
// stamps always rise. Copies must still end the same here, and stay editable.

/** Each property makes hundreds of documents, which takes seconds with coverage on a busy machine. */
const SLOW_MS = 60_000;

const PHONES = ['a', 'b', 'c', 'd'] as const;
const phone = fc.constantFrom(...PHONES);
const DAY = '2026-12-19';
// A date as it's sent, the text it writes as, one written another way, and a kind no app knows.
const small = fc.constantFrom(
  'x',
  'y',
  1,
  null,
  DAY,
  { $type: 'Temporal.PlainDate', $value: DAY },
  { $type: 'Temporal.PlainDate', $value: '20261219' },
  { $type: 'Later.Kind', $value: DAY },
  { $type: 'URL', $value: 'https://a.example/' },
);
const BOOKS = ['b1', 'b2'] as const;
const READERS = ['r1', 'r2'] as const;
const bookId = fc.constantFrom(...BOOKS);
/** A book: an item of a list. */
const book = bookId.map((id): Path => ['books', [id]]);
/** A book's reader: a member of a set inside the list's item, which may hold a note. */
const reader = fc
  .tuple(bookId, fc.constantFrom(...READERS))
  .map(([of, id]): Path => ['books', [of], 'readBy', [id]]);
/** How many of each phone's changes something claims to have seen, true or not. */
// Mostly a phone's first change or two, so a later one of its changes often isn't covered.
const seen = fc.dictionary(phone, fc.constantFrom(1, 1, 2, 4), { maxKeys: 2 });

// Mostly writes of one value, so changes often meet there. The rest meet in two books: a book
// put in or taken out while another phone writes its title, or who has read it.
const write = fc.oneof(
  { arbitrary: fc.constant({ kind: 'set', path: ['t'], value: 'x' }), weight: 4 },
  fc.record({ kind: fc.constant('set'), path: fc.constantFrom(['t'], ['u']), value: small }),
  fc.record({ kind: fc.constant('add'), path: book, after: fc.option(bookId) }),
  fc.record({
    kind: fc.constant('set'),
    path: book.map((at): Path => [...at, 'title']),
    value: small,
  }),
  fc.record({ kind: fc.constant('remove'), path: fc.oneof(book, reader) }),
  fc.record({ kind: fc.constant('add'), path: reader }),
  fc.record({
    kind: fc.constant('set'),
    path: reader.map((at): Path => [...at, 'note']),
    value: small,
  }),
);

/** A few changes for each of `phones`, numbered in order as any change must be, else anything. */
function changesBy(phones: readonly string[]) {
  return fc
    .tuple(
      ...phones.map((name) =>
        fc
          .array(fc.record({ writes: fc.array(write, { minLength: 1, maxLength: 3 }) }), {
            maxLength: 3,
          })
          .map((made) =>
            made.map((each, index) => ({
              at: { phone: name, seq: index + 1 },
              saw: {},
              writes: each.writes,
            })),
          ),
      ),
    )
    .map((made) => made.flat());
}
/** Changes by phones no whole state here counts, so none can disagree with one. */
const changesByOthers = changesBy(['y', 'z']);

/** A few changes for each phone, numbered in order as any change must be, and otherwise anything. */
const changes = fc
  .tuple(
    ...PHONES.map((name) =>
      fc
        .array(fc.record({ saw: seen, writes: fc.array(write, { minLength: 1, maxLength: 3 }) }), {
          maxLength: 4,
        })
        .map((made) =>
          made.map((each, index) => ({
            at: { phone: name, seq: index + 1 },
            saw: each.saw,
            writes: each.writes,
          })),
        ),
    ),
  )
  .map((made) => made.flat());

type AnyChange = { readonly at: { readonly phone: string; readonly seq: number } };

/** `copy` once it has been sent `list` over and over, in the order given, until it takes no more. */
function sentAll(copy: SharedCopy, list: readonly AnyChange[], batch: number): SharedCopy {
  let [before, after] = [copy, copy];
  do {
    before = after;
    for (let from = 0; from < list.length; from += batch) {
      after = receive(after, { kind: 'changes', changes: list.slice(from, from + batch) });
    }
  } while (after !== before);
  return after;
}

/** What `copy` shows at each place at or beneath `path`, by the place. */
function shownBeneath(copy: SharedCopy, path: Path): readonly (readonly [string, unknown])[] {
  // A place's name starts with its path, less the bracket that ends it.
  const start = JSON.stringify(path).slice(0, -1);
  return [...saidBy(copy).values].filter(([place]) => place.startsWith(start));
}

/**
 * Fails unless every phone, new or known, can still change each value of `copy`, take a book
 * out with all it holds, and put one in.
 */
function expectEditable(copy: SharedCopy): void {
  const [out, back]: readonly [Path, Path] = [
    ['books', ['b1']],
    ['books', ['b2']],
  ];
  for (const name of [...PHONES, 'new']) {
    const edited = record(copy, name, [
      { kind: 'set', path: ['t'], value: 'edited' },
      { kind: 'set', path: ['u'], value: 'edited' },
      { kind: 'remove', path: out },
      { kind: 'add', path: back },
      { kind: 'set', path: [...back, 'title'], value: 'edited' },
    ]);
    expect(edited).not.toBeNull();
    const after = edited ?? copy;
    expect(shownBeneath(after, ['t'])).toStrictEqual([['["t"]', 'edited']]);
    expect(shownBeneath(after, ['u'])).toStrictEqual([['["u"]', 'edited']]);
    // The phone had heard all the book held, so nothing of it is left.
    expect(shownBeneath(after, out)).toStrictEqual([[`${JSON.stringify(out)} here`, false]]);
    expect(shownBeneath(after, back)).toStrictEqual([
      [`${JSON.stringify(back)} here`, true],
      [JSON.stringify([...back, 'title']), 'edited'],
    ]);
  }
}

function whole(copy: SharedCopy) {
  return messageFor(compact(copy), {});
}

describe('changes from broken or hostile phones', () => {
  it(
    'leave every copy the same, in whatever order and batches they arrive',
    () => {
      fc.assert(
        fc.property(
          changes,
          fc.array(fc.nat(), { minLength: 40, maxLength: 40 }),
          fc.integer({ min: 1, max: 5 }),
          (made, keys, batch) => {
            const shuffled = made
              .map((change, index) => ({ change, key: keys[index % keys.length] ?? 0 }))
              .toSorted((a, b) => a.key - b.key)
              .map(({ change }) => change);
            const [one, two] = [
              sentAll(emptyCopy(), made, 100),
              sentAll(emptyCopy(), shuffled, batch),
            ];

            expect(versionOf(two)).toStrictEqual(versionOf(one));
            expect(two.state).toStrictEqual(one.state);
            // A copy with nothing takes all of it, so the state is one a copy can receive.
            expect(receive(emptyCopy(), whole(two)).state).toStrictEqual(two.state);
          },
        ),
        // Cheap, and the orders that differ are rare: one of a phone's changes seen, and not the next.
        { numRuns: 1_000 },
      );
    },
    SLOW_MS,
  );

  it(
    'leave every value one that any phone can still change, and every book one it can take out',
    () => {
      fc.assert(
        fc.property(changes, (made) => {
          expectEditable(sentAll(emptyCopy(), made, 100));
        }),
      );
    },
    SLOW_MS,
  );
});

type Counts = Readonly<Record<string, number>>;
type Held = Readonly<Record<string, unknown>>;

/** `held` less the keys that hold nothing, or undefined when that's all of them: a copy stores no empty part. */
function filled(held: Held): Held | undefined {
  const left = Object.entries(held).filter(([, each]) => each !== undefined);
  return left.length === 0 ? undefined : Object.fromEntries(left);
}

/** The node that holds only this value's writes, if any. */
function valueOf(cell: unknown): Held | undefined {
  return filled({ cell });
}

/**
 * Cells, places and entries whose writes are by `phones`, numbered up to `count`. With the phones
 * a state's version counts, these are what a copy could hold, though no honest phones made them.
 * With others, they're what no copy could.
 */
function partsFor(phones: readonly string[], count: (phone: string) => number) {
  const stamp = fc
    .tuple(fc.constantFrom(...phones), fc.nat({ max: 4 }), fc.nat({ max: 2 }))
    .map(([by, seq, place]) => [by, (seq % count(by)) + 1, place] as const);
  function cellOf(value: fc.Arbitrary<unknown>) {
    return (
      fc
        .uniqueArray(fc.record({ value, at: stamp }), {
          minLength: 1,
          maxLength: 4,
          selector: ({ at }) => at[0],
        })
        // In stamp order, as a copy holds them. One in sixteen has a phone twice, which no copy
        // holds: a state has ten or so cells, and one such cell is enough to refuse it.
        .chain((writes) =>
          fc.nat({ max: 31 }).map((drawn) => {
            const sorted = writes.toSorted((a, b) => (a.at[0] < b.at[0] ? -1 : 1));
            const [first] = sorted;
            if (drawn > 1 || first === undefined) return sorted;
            // A second, different write by one phone, at the end or, out of order, at the start.
            const [by, seq, place] = first.at;
            const second = { value: 'second', at: [by, seq, place + 1] as const };
            return drawn === 0 ? [...sorted, second] : [second, ...sorted];
          }),
        )
    );
  }
  const cell = cellOf(small);
  // Whether an entry is in: true or false from an honest phone, and anything from another.
  const here = cellOf(fc.oneof({ arbitrary: fc.boolean(), weight: 3 }, small));
  function maybe<T>(part: fc.Arbitrary<T>) {
    return fc.option(part, { nil: undefined });
  }
  const placed = fc.record({ after: fc.option(bookId), at: stamp });
  // A member of a set, which an honest phone gives no place.
  const member = fc
    .record({ placed: maybe(placed), here: maybe(here), note: maybe(cell) })
    .map(({ note, ...entry }) =>
      filled({ ...entry, node: filled({ parts: filled({ note: valueOf(note) }) }) }),
    );
  const item = fc
    .record({
      placed: maybe(placed),
      here: maybe(here),
      title: maybe(cell),
      r1: maybe(member),
      r2: maybe(member),
    })
    .map(({ title, r1, r2, ...entry }) => {
      const readBy = filled({ entries: filled({ 'id:r1': r1, 'id:r2': r2 }) });
      return filled({
        ...entry,
        node: filled({ parts: filled({ title: valueOf(title), readBy }) }),
      });
    });
  const root = fc
    .record({ t: maybe(cell), u: maybe(cell), b1: maybe(item), b2: maybe(item) })
    .map(({ t, u, b1, b2 }) => {
      const books = filled({ entries: filled({ 'id:b1': b1, 'id:b2': b2 }) });
      return filled({ parts: filled({ t: valueOf(t), u: valueOf(u), books }) }) ?? {};
    });
  return { root };
}

/** A whole state in the right form. About a quarter are ones a copy could hold. */
const anyState = fc
  .record({
    version: fc.dictionary(phone, fc.integer({ min: 1, max: 5 }), { minKeys: 1 }),
    kind: fc.constantFrom('held', 'held', 'held', 'unheard', 'tooMany'),
  })
  .chain(({ version, kind }) => {
    const counts: Counts = version;
    const { root } = partsFor(
      kind === 'unheard' ? PHONES : Object.keys(version),
      (by) => (counts[by] ?? 1) + (kind === 'tooMany' ? 1 : 0),
    );
    return fc.record({ format: fc.constant(5), version: fc.constant(version), root });
  });

/** What a copy makes of `state` when it's all the copy has heard. */
function holding(state: unknown): SharedCopy {
  return receive(emptyCopy(), { kind: 'whole', state });
}

describe('whole states from broken or hostile phones', () => {
  it(
    'merge to the same in any order and grouping, with each other and with changes',
    () => {
      fc.assert(
        fc.property(anyState, anyState, changes, (x, y, made) => {
          const [a, b, c] = [holding(x), holding(y), sentAll(emptyCopy(), made, 100)];
          const ab = receive(a, whole(b));

          expect(ab.state).toStrictEqual(receive(b, whole(a)).state);
          expect(receive(ab, whole(c)).state).toStrictEqual(
            receive(a, whole(receive(b, whole(c)))).state,
          );
          expect(receive(ab, whole(b)).state).toStrictEqual(ab.state);
          expect(receive(a, whole(a)).state).toStrictEqual(a.state);
        }),
      );
    },
    SLOW_MS,
  );

  it(
    'give the same whether a copy takes one before or after changes by other phones',
    () => {
      fc.assert(
        fc.property(anyState, changesByOthers, (x, made) => {
          const stateFirst = sentAll(holding(x), made, 100);
          const changesFirst = receive(sentAll(emptyCopy(), made, 100), whole(holding(x)));

          expect(changesFirst.state).toStrictEqual(stateFirst.state);
        }),
      );
    },
    SLOW_MS,
  );

  it(
    'leave every value one that any phone can still change, and every book one it can take out, alone or merged',
    () => {
      fc.assert(
        fc.property(anyState, anyState, changes, (x, y, made) => {
          const merged = sentAll(receive(holding(x), whole(holding(y))), made, 100);
          expectEditable(holding(x));
          expectEditable(merged);
        }),
      );
    },
    SLOW_MS,
  );

  it('are taken often enough to test, and refused often enough to matter', () => {
    // oxlint-disable-next-line property/no-random -- measures how often the states above are taken, which no single input can. Its seed is fixed.
    const states = fc.sample(anyState, { numRuns: 200, seed: 1 });
    const taken = states.filter((state) => versionOf(holding(state)) !== versionOf(emptyCopy()));

    expect(taken.length).toBeGreaterThan(30);
    expect(taken.length).toBeLessThan(150);
    // Making the states is slow with coverage on, and a loaded machine.
  }, 60_000);
});
