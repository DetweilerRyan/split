import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import {
  type SharedCopy,
  compact,
  emptyCopy,
  messageFor,
  readCopy,
  receive,
  record,
  versionOf,
} from './sharedDocument';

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
const bookId = fc.constantFrom('b1', 'b2');
const book = bookId.map((id) => ({ table: 'books', id }));
/** How many of each phone's changes something claims to have seen, true or not. */
// Mostly a phone's first change or two, so a later one of its changes often isn't covered.
const seen = fc.dictionary(phone, fc.constantFrom(1, 1, 2, 4), { maxKeys: 2 });

// Mostly writes of one value, so changes often meet there.
const write = fc.oneof(
  { arbitrary: fc.constant({ kind: 'setValues', values: { t: 'x' } }), weight: 4 },
  fc.record({
    kind: fc.constant('setValues'),
    values: fc.dictionary(fc.constantFrom('t', 'u'), small, { minKeys: 1 }),
  }),
  fc.record({
    kind: fc.constant('addRow'),
    table: fc.constant('books'),
    id: bookId,
    given: fc.constant({}),
    values: fc.dictionary(fc.constant('title'), small),
    after: fc.option(bookId),
  }),
  fc.record({
    kind: fc.constant('setRow'),
    table: fc.constant('books'),
    id: bookId,
    values: fc.record({ title: small }),
  }),
  fc.record({ kind: fc.constant('removeRow'), table: fc.constant('books'), id: bookId }),
  fc.record({
    kind: fc.constant('setLink'),
    link: fc.constant('read'),
    from: book,
    to: book,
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

/** Fails unless every phone, new or known, can still change a value of `copy`. */
function expectEditable(copy: SharedCopy): void {
  for (const name of [...PHONES, 'new']) {
    const edited = record(copy, name, [
      { kind: 'setValues', values: { t: 'edited', u: 'edited' } },
    ]);
    expect(edited).not.toBeNull();
    expect(readCopy(edited ?? copy).values).toStrictEqual({ t: 'edited', u: 'edited' });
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
    'leave every value one that any phone can still change',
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

/**
 * Cells and rows whose writes are by `phones`, numbered up to `count`. With the phones a state's
 * version counts, these are what a copy could hold, though no honest phones made them. With
 * others, they're what no copy could.
 */
function partsFor(phones: readonly string[], count: (phone: string) => number) {
  const stamp = fc
    .tuple(fc.constantFrom(...phones), fc.nat({ max: 4 }), fc.nat({ max: 2 }))
    .map(([by, seq, place]) => [by, (seq % count(by)) + 1, place] as const);
  const cell = fc
    .uniqueArray(fc.record({ value: small, at: stamp }), {
      minLength: 1,
      maxLength: 4,
      selector: ({ at }) => at[0],
    })
    // In stamp order, as a copy holds them. One in four has a phone twice, which no copy holds.
    .chain((writes) =>
      fc.nat({ max: 7 }).map((drawn) => {
        const sorted = writes.toSorted((a, b) => (a.at[0] < b.at[0] ? -1 : 1));
        const [first] = sorted;
        if (drawn > 1 || first === undefined) return sorted;
        // A second, different write by one phone, at the end or, out of order, at the start.
        const [by, seq, place] = first.at;
        const second = { value: 'second', at: [by, seq, place + 1] as const };
        return drawn === 0 ? [...sorted, second] : [second, ...sorted];
      }),
    );
  const row = fc.record({
    added: fc.option(fc.record({ after: fc.option(bookId), given: fc.constant({}), at: stamp })),
    values: fc.dictionary(fc.constant('title'), cell),
    removed: fc.boolean(),
  });
  return { cell, row };
}

/** A whole state in the right form. About half are ones a copy could hold. */
const anyState = fc
  .record({
    version: fc.dictionary(phone, fc.integer({ min: 1, max: 5 }), { minKeys: 1 }),
    kind: fc.constantFrom('held', 'held', 'held', 'unheard', 'tooMany'),
  })
  .chain(({ version, kind }) => {
    const counts: Counts = version;
    const { cell, row } = partsFor(
      kind === 'unheard' ? PHONES : Object.keys(version),
      (by) => (counts[by] ?? 1) + (kind === 'tooMany' ? 1 : 0),
    );
    return fc.record({
      format: fc.constant(4),
      version: fc.constant(version),
      values: fc.dictionary(fc.constantFrom('t', 'u'), cell),
      tables: fc.dictionary(
        fc.constant('books'),
        fc.dictionary(
          bookId.map((id) => `id:${id}`),
          row,
        ),
      ),
      links: fc.dictionary(
        fc.constant('read'),
        fc.dictionary(
          fc.constantFrom('["books","b1","books","b2"]', '["books","b2","books","b2"]'),
          cell,
        ),
      ),
    });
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
    'leave every value one that any phone can still change, alone or merged',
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
