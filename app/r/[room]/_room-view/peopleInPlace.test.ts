import { describe, expect, it } from 'vitest';

import { type PlacedRow, placeRows, withoutGaps } from './peopleInPlace';

type Person = { readonly id: string };

const ana: Person = { id: 'ana' };
const ben: Person = { id: 'ben' };
const cy: Person = { id: 'cy' };
const dee: Person = { id: 'dee' };

/** Every removal leaves a gap. */
function always() {
  return true;
}

/** Rows written short: a person's id, or a gap's as `(id)`. */
function shown(rows: readonly PlacedRow<Person>[]): readonly string[] {
  return rows.map(({ kind, person }) => (kind === 'gap' ? `(${person.id})` : person.id));
}

describe('placing the people on a receipt in their rows', () => {
  it('lists everyone in their order the first time', () => {
    expect(shown(placeRows([], [ana, ben, cy], always))).toStrictEqual(['ana', 'ben', 'cy']);
  });

  it('leaves a gap where someone removed was', () => {
    const before = placeRows([], [ana, ben, cy], always);
    expect(shown(placeRows(before, [ana, cy], always))).toStrictEqual(['ana', '(ben)', 'cy']);
  });

  it('leaves a gap at the top for someone removed from the top', () => {
    const before = placeRows([], [ana, ben], always);
    expect(shown(placeRows(before, [ben], always))).toStrictEqual(['(ana)', 'ben']);
  });

  it('keeps a gap after the row it followed as others come and go', () => {
    const gap = placeRows(placeRows([], [ana, ben, cy], always), [ana, cy], always);
    expect(shown(placeRows(gap, [dee, ana, cy], always))).toStrictEqual([
      'dee',
      'ana',
      '(ben)',
      'cy',
    ]);
  });

  it('keeps gaps side by side in the order they were', () => {
    const gaps = placeRows(placeRows([], [ana, ben, cy, dee], always), [ana, dee], always);
    expect(shown(gaps)).toStrictEqual(['ana', '(ben)', '(cy)', 'dee']);
    expect(shown(placeRows(gaps, [ana, dee], always))).toStrictEqual([
      'ana',
      '(ben)',
      '(cy)',
      'dee',
    ]);
  });

  it('drops the gap of someone who is back, listing them in their order', () => {
    const gap = placeRows(placeRows([], [ana, ben, cy], always), [ana, cy], always);
    expect(shown(placeRows(gap, [ana, ben, cy], always))).toStrictEqual(['ana', 'ben', 'cy']);
  });

  it('leaves no gap for someone `leavesGap` says leaves none', () => {
    const before = placeRows([], [ana, ben, cy], always);
    expect(shown(placeRows(before, [ana, cy], (id) => id !== 'ben'))).toStrictEqual(['ana', 'cy']);
  });

  it('keeps a gap already there, whatever `leavesGap` says', () => {
    const gap = placeRows(placeRows([], [ana, ben, cy], always), [ana, cy], always);
    expect(shown(placeRows(gap, [ana, cy], () => false))).toStrictEqual(['ana', '(ben)', 'cy']);
  });

  it('closes every gap', () => {
    const gaps = placeRows(placeRows([], [ana, ben, cy, dee], always), [ana, dee], always);
    expect(shown(withoutGaps(gaps, always))).toStrictEqual(['ana', 'dee']);
  });

  it('closes only the gaps it is told to', () => {
    const gaps = placeRows(placeRows([], [ana, ben, cy, dee], always), [ana, dee], always);
    expect(shown(withoutGaps(gaps, (id) => id === 'cy'))).toStrictEqual(['ana', '(ben)', 'dee']);
  });
});
