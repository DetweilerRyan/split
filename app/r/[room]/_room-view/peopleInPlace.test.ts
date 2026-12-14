import { describe, expect, it } from 'vitest';
import { type PlacedRow, placeRows, withoutGaps } from './peopleInPlace';

type Person = { readonly id: string };

const ana: Person = { id: 'ana' };
const ben: Person = { id: 'ben' };
const cy: Person = { id: 'cy' };
const dee: Person = { id: 'dee' };

/** Rows written short: a person's id, or a gap's as `(id)`. */
function shown(rows: readonly PlacedRow<Person>[]): readonly string[] {
  return rows.map(({ kind, person }) => (kind === 'gap' ? `(${person.id})` : person.id));
}

describe('placing the people on a receipt in their rows', () => {
  it('lists everyone in their order the first time', () => {
    expect(shown(placeRows([], [ana, ben, cy]))).toStrictEqual(['ana', 'ben', 'cy']);
  });

  it('leaves a gap where someone removed was', () => {
    const before = placeRows([], [ana, ben, cy]);
    expect(shown(placeRows(before, [ana, cy]))).toStrictEqual(['ana', '(ben)', 'cy']);
  });

  it('leaves a gap at the top for someone removed from the top', () => {
    const before = placeRows([], [ana, ben]);
    expect(shown(placeRows(before, [ben]))).toStrictEqual(['(ana)', 'ben']);
  });

  it('keeps a gap after the row it followed as others come and go', () => {
    const gap = placeRows(placeRows([], [ana, ben, cy]), [ana, cy]);
    expect(shown(placeRows(gap, [dee, ana, cy]))).toStrictEqual(['dee', 'ana', '(ben)', 'cy']);
  });

  it('keeps gaps side by side in the order they were', () => {
    const gaps = placeRows(placeRows([], [ana, ben, cy, dee]), [ana, dee]);
    expect(shown(gaps)).toStrictEqual(['ana', '(ben)', '(cy)', 'dee']);
    expect(shown(placeRows(gaps, [ana, dee]))).toStrictEqual(['ana', '(ben)', '(cy)', 'dee']);
  });

  it('drops the gap of someone who is back, listing them in their order', () => {
    const gap = placeRows(placeRows([], [ana, ben, cy]), [ana, cy]);
    expect(shown(placeRows(gap, [ana, ben, cy]))).toStrictEqual(['ana', 'ben', 'cy']);
  });

  it('closes every gap', () => {
    const gaps = placeRows(placeRows([], [ana, ben, cy, dee]), [ana, dee]);
    expect(shown(withoutGaps(gaps))).toStrictEqual(['ana', 'dee']);
  });
});
