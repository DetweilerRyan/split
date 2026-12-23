import { describe, expect, it } from 'vitest';

import { asLastSaid, nextDue } from './shownItems';
import { listOf } from './shownItems.testing';

describe('a change to who’s listed', () => {
  it.each([
    ['someone added', ['ana', 'ben', 'cy']],
    ['someone removed', ['ana']],
    ['a new order', ['ben', 'ana']],
  ])('shows on a page at rest: %s', (_, next) => {
    const list = listOf(['ana', 'ben']);
    list.give(next);
    list.draw();
    expect(list.shown()).toStrictEqual(next);
    expect(list.played()).toBe(1);
  });

  it('waits until the page is at rest', () => {
    const list = listOf(['ana', 'ben']);
    list.rests(false);
    list.give(['ana']);
    list.draw();
    expect(list.shown()).toStrictEqual(['ana', 'ben']);

    list.rests(true);
    list.draw();

    expect(list.shown()).toStrictEqual(['ana']);
  });

  it('shows what came while it waited together, playing once', () => {
    const list = listOf(['ana', 'ben']);
    list.rests(false);
    list.give(['ana', 'ben', 'cy']);
    list.give(['ana', 'cy']);
    list.rests(true);
    list.draw();
    expect(list.shown()).toStrictEqual(['ana', 'cy']);
    expect(list.played()).toBe(1);
  });

  it('never shows someone added and then removed while it waited, and plays nothing', () => {
    const list = listOf(['ana', 'ben']);
    list.rests(false);
    list.give(['ana', 'ben', 'cy']);
    list.give(['ana', 'ben']);
    list.rests(true);
    list.draw();
    expect(list.shown()).toStrictEqual(['ana', 'ben']);
    expect(list.played()).toBe(0);
  });

  it('waits again when a finger lands before it’s drawn', () => {
    const list = listOf(['ana', 'ben']);
    list.give(['ana']);
    list.rests(false);
    list.draw();
    expect(list.shown()).toStrictEqual(['ana', 'ben']);
    list.rests(true);
    list.draw();
    expect(list.shown()).toStrictEqual(['ana']);
  });

  it('isn’t one when only what an item says changes', () => {
    const listed = [{ id: 'ana', owes: 1 }];
    const now = { newest: [{ id: 'ana', owes: 2 }], atRest: true, listed };
    expect(nextDue(listed, now)).toBe(listed);
  });

  it('stays the same one while it waits to be drawn, though what an item says changes', () => {
    const listed = [{ id: 'ana', owes: 1 }];
    const due = [{ id: 'ben', owes: 1 }];
    expect(nextDue(due, { newest: [{ id: 'ben', owes: 2 }], atRest: true, listed })).toBe(due);
  });
});

describe('what an item says', () => {
  const [ana, ben] = [
    { id: 'ana', owes: 1 },
    { id: 'ben', owes: 1 },
  ];

  it('is what it says newest, whatever it said as it was listed', () => {
    const newest = [{ id: 'ana', owes: 3 }, ben];
    expect(asLastSaid([ana, ben], { newest, said: [{ id: 'ana', owes: 2 }, ben] })).toStrictEqual(
      newest,
    );
  });

  it('is what it last said, once it’s gone', () => {
    const said = [ana, { id: 'ben', owes: 5 }];
    expect(asLastSaid([ana, ben], { newest: [ana], said })).toStrictEqual(said);
  });

  it('is what it said as it was listed, when it went before it said anything else', () => {
    expect(asLastSaid([ana, ben], { newest: [ana], said: [ana] })).toStrictEqual([ana, ben]);
  });

  it('keeps the list one and the same until something changes', () => {
    const said = [ana, ben];
    expect(asLastSaid([ana, ben], { newest: [ben, ana], said })).toBe(said);
    expect(asLastSaid([ana], { newest: said, said })).not.toBe(said);
  });
});
