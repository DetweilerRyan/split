import { assert, describe, expect, expectTypeOf, it } from 'vitest';

import { record } from './copy';
import {
  type SharedCopy,
  emptyCopy,
  messageFor,
  receive,
  shared,
  versionOf,
} from './sharedDocument';
import type { Write } from './write';

// A record, read here as a whole document or as a list's item.

/** The copy an action made, which mustn't have refused. */
function made(copy: SharedCopy | null): SharedCopy {
  assert(copy !== null, 'The action refused.');
  return copy;
}

/**
 * `copy` once `phone` has made `writes` with no description to check them, as a broken or hostile
 * phone does.
 */
function hostile(copy: SharedCopy, writes: readonly Write[], phone = 'hostile'): SharedCopy {
  return made(record(copy, phone, writes));
}

/** `a` and `b` once each has heard the other. */
function synced(a: SharedCopy, b: SharedCopy): readonly [SharedCopy, SharedCopy] {
  return [receive(a, messageFor(b, versionOf(a))), receive(b, messageFor(a, versionOf(b)))];
}

describe('a record', () => {
  const place = shared.record({
    name: shared.string().min(1).fallback('A library'),
    floors: shared.number().int().min(1).fallback(1),
    motto: shared.string(),
    address: shared.record({ street: shared.string().fallback(''), door: shared.number() }),
  });

  it('shows every named part of a copy nobody has written to, each as its fallback', () => {
    const shown = place.read(emptyCopy());

    expectTypeOf(shown).toEqualTypeOf<{
      readonly name: string;
      readonly floors: number;
      readonly motto: string | undefined;
      readonly address: { readonly street: string; readonly door: number | undefined };
    }>();
    expect(shown).toStrictEqual({
      name: 'A library',
      floors: 1,
      motto: undefined,
      address: { street: '', door: undefined },
    });
  });

  it('gives each part’s actions under its name, typed as the part’s', () => {
    const act = place.on(emptyCopy(), 'a');

    expectTypeOf(act.name.set).toEqualTypeOf<(value: string) => SharedCopy | null>();
    expectTypeOf(act.address.door.set).toEqualTypeOf<(value: number) => SharedCopy | null>();
    expect(Object.keys(act)).toStrictEqual(['name', 'floors', 'motto', 'address']);
    expect(Object.keys(act.address)).toStrictEqual(['street', 'door']);
  });

  it('writes one part, and leaves every other as it was', () => {
    const named = made(place.on(emptyCopy(), 'a').name.set('Hall'));
    const numbered = made(place.on(named, 'a').address.door.set(7));

    expect(place.read(named)).toStrictEqual({
      name: 'Hall',
      floors: 1,
      motto: undefined,
      address: { street: '', door: undefined },
    });
    expect(place.read(numbered)).toStrictEqual({
      name: 'Hall',
      floors: 1,
      motto: undefined,
      address: { street: '', door: 7 },
    });
  });

  it('refuses through a part what the part refuses', () => {
    const act = place.on(emptyCopy(), 'a');

    expect(act.name.set('')).toBeNull();
    expect(act.floors.set(1.5)).toBeNull();
    expect(act.address.door.set(Number.NaN)).toBeNull();
  });

  it('merges parts two phones wrote at once, each on its own', () => {
    const [left, right] = synced(
      made(place.on(emptyCopy(), 'b').name.set('Hall')),
      made(place.on(emptyCopy(), 'c').address.street.set('High Street')),
    );
    const merged = {
      name: 'Hall',
      floors: 1,
      motto: undefined,
      address: { street: 'High Street', door: undefined },
    };

    expect([place.read(left), place.read(right)]).toStrictEqual([merged, merged]);
  });

  it('shows the same whatever a hostile phone stored beside its parts, or in place of them', () => {
    const copy = hostile(made(place.on(emptyCopy(), 'a').name.set('Hall')), [
      { kind: 'set', path: [], value: 'not a record' },
      { kind: 'set', path: ['extra'], value: 1 },
      { kind: 'add', path: [['emma']], after: null },
      { kind: 'set', path: ['address'], value: 'nowhere' },
      { kind: 'set', path: ['motto', 'inside'], value: 'x' },
      { kind: 'add', path: ['floors', ['emma']] },
    ]);

    expect(place.read(copy)).toStrictEqual({
      name: 'Hall',
      floors: 1,
      motto: undefined,
      address: { street: '', door: undefined },
    });
  });

  it.each(['constructor', 'toString', 'valueOf', 'hasOwnProperty'])(
    'reads and writes a part named %s',
    (name) => {
      const odd = shared.record({ [name]: shared.string().fallback('none') });
      const copy = made(odd.on(emptyCopy(), 'a')[name]?.set('x') ?? null);

      expect(odd.read(emptyCopy())).toStrictEqual({ [name]: 'none' });
      expect(odd.read(copy)).toStrictEqual({ [name]: 'x' });
    },
  );

  it.each([
    ['with an underscore', 'first_name'],
    ['that starts with a capital', 'Name'],
    ['that starts with a digit', '1st'],
    ['with a letter that isn’t a to z', 'café'],
    ['of __proto__', '__proto__'],
    ['of 41 characters', 'x'.repeat(41)],
    ['with nothing in it', ''],
  ])('throws, where it’s described, for a part with a name %s', (_, name) => {
    expect(() => shared.record({ [name]: shared.string() })).toThrow(
      new Error(
        `A record's part can't be named ${JSON.stringify(name)}: use up to 40 letters and digits, the first a lower-case letter.`,
      ),
    );
  });

  it('throws for one name no copy takes among others that are fine, however deep it’s used', () => {
    expect(() =>
      shared.record({
        name: shared.string(),
        first_name: shared.string(),
        floors: shared.number(),
      }),
    ).toThrow(/can't be named "first_name"/);
    expect(() =>
      shared.record({ shelves: shared.list(shared.record({ Name: shared.string() })) }),
    ).toThrow(/can't be named "Name"/);
  });

  it.each(['a', 'a1B', 'x'.repeat(40)])('takes a part named %s, and writes to it', (name) => {
    const fine = shared.record({ [name]: shared.string() });
    const copy = made(fine.on(emptyCopy(), 'a')[name]?.set('x') ?? null);

    expect(fine.read(copy)).toStrictEqual({ [name]: 'x' });
  });

  it('shows no parts when it names none', () => {
    const none = shared.record({});

    expect(none.read(emptyCopy())).toStrictEqual({});
    expect(none.on(emptyCopy(), 'a')).toStrictEqual({});
  });

  describe('filled as a new item of a list', () => {
    const books = shared.list(
      shared.record({
        title: shared.string().min(1).fallback('Untitled'),
        by: shared.string().fallback('Anon'),
        pages: shared.number(),
        cover: shared.record({ colour: shared.string().fallback('plain') }),
      }),
    );

    it('sets only the parts given, however deep', () => {
      const copy = made(
        books.on(emptyCopy(), 'a').insert('emma', { title: 'Emma', cover: { colour: 'red' } }),
      );

      expect(books.read(copy)).toStrictEqual([
        {
          id: 'emma',
          value: { title: 'Emma', by: 'Anon', pages: undefined, cover: { colour: 'red' } },
        },
      ]);
      expect(copy.log.at(-1)?.writes).toStrictEqual([
        { kind: 'add', path: [['emma']], after: null },
        { kind: 'set', path: [['emma'], 'title'], value: 'Emma' },
        { kind: 'set', path: [['emma'], 'cover', 'colour'], value: 'red' },
      ]);
    });

    it('sets nothing when given no parts', () => {
      const copy = made(books.on(emptyCopy(), 'a').insert('emma', {}));

      expect(books.read(copy)).toStrictEqual([
        {
          id: 'emma',
          value: { title: 'Untitled', by: 'Anon', pages: undefined, cover: { colour: 'plain' } },
        },
      ]);
      expect(copy.log.at(-1)?.writes).toStrictEqual([
        { kind: 'add', path: [['emma']], after: null },
      ]);
    });

    it('refuses a new one when a part given fails its check, however deep', () => {
      const act = books.on(emptyCopy(), 'a');

      expect(act.insert('emma', { title: '', by: 'Austen' })).toBeNull();
      expect(act.insert('emma', { title: 'Emma', pages: Number.NaN })).toBeNull();
      expect(
        act.insert('emma', { title: 'Emma', cover: { colour: 7 as unknown as string } }),
      ).toBeNull();
    });
  });
});
