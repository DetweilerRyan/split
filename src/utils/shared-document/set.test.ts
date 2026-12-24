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

// A set, read here as a whole document or inside another part. entry.test.ts has the rules it
// shares with a list, and the order its members show in.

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

type BookId = string & { readonly book: true };
const bookId = shared
  .string()
  .regex(/^[a-z]+$/)
  .brand<BookId>();
const emma = 'emma' as BookId;

describe('a set', () => {
  const tags = shared.set(shared.string().min(1));

  /** A copy in which `phone` put each of `members` in, in order. */
  function holding(members: readonly string[], phone = 'm', copy = emptyCopy()): SharedCopy {
    return members.reduce((before, member) => made(tags.on(before, phone).add(member)), copy);
  }

  it('shows no members in a copy nobody has written to', () => {
    expectTypeOf(tags.read(emptyCopy())).toEqualTypeOf<readonly string[]>();
    expect(tags.read(emptyCopy())).toStrictEqual([]);
  });

  it('shows a member once it’s put in, and not once it’s taken out', () => {
    const copy = holding(['fiction', 'classic']);
    const act = tags.on(copy, 'z');

    expectTypeOf(act.add).toEqualTypeOf<(member: string) => SharedCopy | null>();
    expectTypeOf(act.remove).toEqualTypeOf<(member: string) => SharedCopy | null>();
    expect(tags.read(copy)).toStrictEqual(['classic', 'fiction']);
    expect(tags.read(made(act.remove('classic')))).toStrictEqual(['fiction']);
    expect(Object.keys(act)).toStrictEqual(['add', 'remove']);
  });

  it('shows a member again once it’s put back', () => {
    const gone = made(tags.on(holding(['fiction']), 'm').remove('fiction'));

    expect(tags.read(made(tags.on(gone, 'z').add('fiction')))).toStrictEqual(['fiction']);
  });

  it('shows text by its code units, whichever was put in first', () => {
    const members = ['b', 'a', 'B', 'c', 'aa', 'ä', '10', '9', 'New York', 'New', 'a!', ' '];
    const ordered = [' ', '10', '9', 'B', 'New', 'New York', 'a', 'a!', 'aa', 'b', 'c', 'ä'];

    expect(tags.read(holding(members))).toStrictEqual(ordered);
    expect(tags.read(holding(members.toReversed()))).toStrictEqual(ordered);
  });

  it('shows numbers by their size, whichever was put in first', () => {
    const counts = shared.set(shared.number());
    const members = [2, 10, -1, 9, 0.5, -10];
    const [one, other] = [members, members.toReversed()].map((order) =>
      order.reduce((copy, member) => made(counts.on(copy, 'a').add(member)), emptyCopy()),
    );

    assert(one !== undefined && other !== undefined);
    expect(counts.read(one)).toStrictEqual([-10, -1, 0.5, 2, 9, 10]);
    expect(counts.read(other)).toStrictEqual([-10, -1, 0.5, 2, 9, 10]);
  });

  describe('of true, false, numbers and text together', () => {
    const mixed = shared.set(
      shared.literal(true, false, 2, 10, -1, '10', '2', 'b', 'B', 'true', ''),
    );
    type Mixed = Parameters<ReturnType<typeof mixed.on>['add']>[0];
    const members: readonly Mixed[] = ['b', 10, true, '2', -1, 'B', false, '', 2, 'true', '10'];
    const ordered = [false, true, -1, 2, 10, '', '10', '2', 'B', 'b', 'true'];

    /** A copy in which `phone` put each of `order` in, in order. */
    function mixing(order: readonly Mixed[], phone: string): SharedCopy {
      return order.reduce((copy, member) => made(mixed.on(copy, phone).add(member)), emptyCopy());
    }

    it('shows false before true, then numbers by size, then text by code units', () => {
      expectTypeOf(mixed.read(emptyCopy())).toEqualTypeOf<readonly Mixed[]>();
      expect(mixed.read(mixing(members, 'a'))).toStrictEqual(ordered);
    });

    it('shows the same from copies that put the members in in different orders', () => {
      const orders = [
        members.toReversed(),
        [...members.slice(8), ...members.slice(0, 8)],
        [...members.slice(5), ...members.slice(0, 5)],
      ];

      expect(orders.map((order) => mixed.read(mixing(order, 'a')))).toStrictEqual([
        ordered,
        ordered,
        ordered,
      ]);
    });

    it('shows the same on both copies when two phones each put some in', () => {
      const [left, right] = synced(
        mixing(members.slice(0, 6), 'z'),
        mixing(members.slice(4).toReversed(), 'b'),
      );

      expect([mixed.read(left), mixed.read(right)]).toStrictEqual([ordered, ordered]);
    });

    it('shows the rest in the same order once some are taken out', () => {
      const all = mixing(members, 'a');
      const fewer = [true, 2, '10', 'b'].reduce<SharedCopy>(
        (copy, member) => made(mixed.on(copy, 'b').remove(member as Mixed)),
        all,
      );

      expect(mixed.read(fewer)).toStrictEqual([false, -1, 10, '', '2', 'B', 'true']);
    });
  });

  it('shows a member once, however often it’s put in', () => {
    const [left, right] = synced(holding(['a', 'a', 'b'], 'x'), holding(['a', 'c'], 'y'));

    expect([tags.read(left), tags.read(right)]).toStrictEqual([
      ['a', 'b', 'c'],
      ['a', 'b', 'c'],
    ]);
  });

  it('holds the number 1 and the text 1 as two members', () => {
    const mixed = shared.set(shared.literal(1, '1'));
    const both = made(mixed.on(made(mixed.on(emptyCopy(), 'a').add('1')), 'a').add(1));

    expect(mixed.read(both)).toStrictEqual([1, '1']);
    expect(mixed.read(made(mixed.on(both, 'a').remove(1)))).toStrictEqual(['1']);
    expect(mixed.read(made(mixed.on(both, 'a').remove('1')))).toStrictEqual([1]);
  });

  it('holds true, false and numbers as members', () => {
    const flags = shared.set(shared.boolean());
    const counts = shared.set(shared.number().int());
    const flagged = made(flags.on(made(flags.on(emptyCopy(), 'a').add(true)), 'a').add(false));
    const counted = made(counts.on(made(counts.on(emptyCopy(), 'a').add(0)), 'a').add(7));

    expectTypeOf(flags.read(flagged)).toEqualTypeOf<readonly boolean[]>();
    expect(flags.read(flagged)).toStrictEqual([false, true]);
    expect(counts.read(counted)).toStrictEqual([0, 7]);
  });

  it('refuses a member that fails the member’s checks, to put in or to take out', () => {
    const act = tags.on(holding(['a']), 'm');

    expect(act.add('')).toBeNull();
    expect(act.remove('')).toBeNull();
    expect(act.add(7 as unknown as string)).toBeNull();
    expect(act.remove(7 as unknown as string)).toBeNull();
  });

  it('refuses a member too long for a copy to hold', () => {
    expect(tags.on(emptyCopy(), 'a').add('x'.repeat(199))).toBeNull();
    expect(tags.on(emptyCopy(), 'a').add('x'.repeat(198))).not.toBeNull();
  });

  it.each([
    ['a number', '7'],
    ['true', 'true'],
    ['null', 'null'],
    ['a list', '["a"]'],
    ['text that fails the member’s checks', '""'],
    ['text that isn’t JSON', 'fiction'],
    ['JSON that isn’t written as a member is', ' "fiction"'],
    ['text written with an escape it doesn’t need', String.raw`"\u0061"`],
  ])('doesn’t show %s that a hostile phone put in', (_, key) => {
    const copy = hostile(holding(['a']), [{ kind: 'add', path: [[key]] }]);

    expect(tags.read(copy)).toStrictEqual(['a']);
  });

  it('doesn’t show a member a hostile phone stored a value under and never put in', () => {
    const copy = hostile(holding(['a']), [
      { kind: 'set', path: [['"ghost"']], value: true },
      { kind: 'remove', path: [['"gone"']] },
    ]);

    expect(tags.read(copy)).toStrictEqual(['a']);
  });

  describe('a member put in and taken out by phones that hadn’t heard each other', () => {
    /** Both copies, after phone c took `a` out and phone b put it in again. */
    function raced(): readonly [SharedCopy, SharedCopy] {
      const base = holding(['a', 'b']);
      return synced(made(tags.on(base, 'c').remove('a')), made(tags.on(base, 'b').add('a')));
    }

    it('is in by default, on both copies', () => {
      const [left, right] = raced();

      expect([tags.read(left), tags.read(right)]).toStrictEqual([
        ['a', 'b'],
        ['a', 'b'],
      ]);
    });

    it('is out where removing wins, on both copies', () => {
      const [left, right] = raced();
      const strict = tags.resolve(shared.removeWins);

      expectTypeOf(strict.read(left)).toEqualTypeOf<readonly string[]>();
      expect([strict.read(left), strict.read(right)]).toStrictEqual([['b'], ['b']]);
    });

    it('is out by default once a phone that heard both takes it out', () => {
      expect(tags.read(made(tags.on(raced()[0], 'a').remove('a')))).toStrictEqual(['b']);
    });

    it('is in where removing wins once a phone that heard both puts it in', () => {
      const strict = tags.resolve(shared.removeWins);

      expect(strict.read(made(strict.on(raced()[0], 'a').add('a')))).toStrictEqual(['a', 'b']);
    });
  });

  describe('of a branded text', () => {
    type Tag = string & { readonly tag: true };
    /** A tag from text: trimmed and in small letters, or null when nothing is left. */
    function parseTag(text: string): Tag | null {
      const tidy = text.trim().toLowerCase();
      return tidy === '' ? null : (tidy as Tag);
    }
    const tidied = shared.set(shared.string().brand(parseTag));

    it('shows each member as the brand, by the checks that earn it', () => {
      const lettered = shared.set(bookId);
      const copy = made(lettered.on(emptyCopy(), 'a').add(emma));

      expectTypeOf(lettered.read(copy)).toEqualTypeOf<readonly BookId[]>();
      expectTypeOf(lettered.on(copy, 'a').add).parameter(0).toEqualTypeOf<BookId>();
      expect(lettered.read(copy)).toStrictEqual(['emma']);
      expect(lettered.on(copy, 'a').add('Emma' as BookId)).toBeNull();
    });

    it('holds a member as its parse gives it, so two spellings of one are one member', () => {
      const once = made(tidied.on(emptyCopy(), 'a').add(' Fiction ' as Tag));
      const twice = made(tidied.on(once, 'a').add('fiction' as Tag));

      expectTypeOf(tidied.read(twice)).toEqualTypeOf<readonly Tag[]>();
      expect(tidied.read(once)).toStrictEqual(['fiction']);
      expect(tidied.read(twice)).toStrictEqual(['fiction']);
      expect(tidied.read(made(tidied.on(twice, 'a').remove('FICTION' as Tag)))).toStrictEqual([]);
    });

    it('refuses what its parse refuses', () => {
      expect(tidied.on(emptyCopy(), 'a').add('   ' as Tag)).toBeNull();
    });

    it('doesn’t show a member a hostile phone stored as its parse wouldn’t give it', () => {
      const copy = hostile(made(tidied.on(emptyCopy(), 'a').add('fiction' as Tag)), [
        { kind: 'add', path: [['" Fiction "']] },
        { kind: 'add', path: [['"CLASSIC"']] },
      ]);

      expect(tidied.read(copy)).toStrictEqual(['fiction']);
    });
  });

  it.each(['__proto__', 'constructor', 'toString', 'hasOwnProperty'])(
    'holds the member %s as any other',
    (member) => {
      const copy = holding(['a', member]);
      const [heard] = synced(emptyCopy(), copy);

      expect(new Set(tags.read(copy))).toStrictEqual(new Set(['a', member]));
      expect(tags.read(heard)).toStrictEqual(tags.read(copy));
      expect(tags.read(made(tags.on(copy, 'm').remove(member)))).toStrictEqual(['a']);
      expect(tags.read(holding(['a']))).toStrictEqual(['a']);
    },
  );

  describe('a member that wouldn’t read back as itself', () => {
    it('is refused where JSON would write it as null', () => {
      const marks = shared.set(shared.literal(Infinity, 5));

      expect(marks.on(emptyCopy(), 'a').add(Infinity)).toBeNull();
      expect(marks.on(emptyCopy(), 'a').remove(Infinity)).toBeNull();
      expect(marks.read(made(marks.on(emptyCopy(), 'a').add(5)))).toStrictEqual([5]);
    });

    it('is refused where its brand gives something new each time', () => {
      const growing = shared.set(shared.string().brand((text) => `${text}!`));

      expect(growing.on(emptyCopy(), 'a').add('k!')).toBeNull();
    });
  });

  describe('filled as a new item of a list', () => {
    const shelves = shared.list(tags);

    it('holds the members given', () => {
      const copy = made(shelves.on(emptyCopy(), 'a').insert('top', ['fiction', 'classic']));

      expect(shelves.read(copy)).toStrictEqual([{ id: 'top', value: ['classic', 'fiction'] }]);
      expect(versionOf(copy)).toStrictEqual({ a: 1 });
    });

    it('refuses the new item when a member given fails the member’s checks', () => {
      expect(shelves.on(emptyCopy(), 'a').insert('top', ['fiction', ''])).toBeNull();
    });

    it('puts a member in and takes one out inside an item', () => {
      const copy = made(shelves.on(emptyCopy(), 'a').insert('top', ['fiction']));
      const added = made(shelves.on(copy, 'a').at('top').add('classic'));

      expect(shelves.read(made(shelves.on(added, 'a').at('top').remove('fiction')))).toStrictEqual([
        { id: 'top', value: ['classic'] },
      ]);
    });
  });
});
