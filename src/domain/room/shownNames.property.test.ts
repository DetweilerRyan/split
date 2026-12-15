import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { nameKey } from '@/domain/receipt/roomSnapshot';

import { shownNames } from './shownNames';

// Names that often share their words, written in different cases and forms, numbered or not, and
// ones with no letter or digit, so two people often type the same name or one another is shown by.
const name = fc.constantFrom(
  'Bob',
  'bob',
  ' BOB ',
  'Bob 2',
  'Bob 3',
  'Zoë',
  'Zoë',
  '李',
  '🙂',
  '🙂 2',
  'Ana',
);
const names = fc.array(name, { maxLength: 12 });

/** What makes two shown names the same: their key, or their text when they have none. */
function sameAs(shown: string): string {
  return nameKey(shown) ?? shown;
}

describe('shownNames', () => {
  it('never shows two people by the same name', () => {
    fc.assert(
      fc.property(names, (typed) => {
        const keys = shownNames(typed).map(sameAs);
        expect(new Set(keys).size).toBe(keys.length);
      }),
    );
  });

  it('shows each person by the name they typed, alone or with a number of 2 or more after it', () => {
    fc.assert(
      fc.property(names, (typed) => {
        shownNames(typed).forEach((shown, index) => {
          const own = typed[index] ?? '';
          const number = shown.slice(own.length);
          expect(shown.startsWith(own)).toBe(true);
          expect(number === '' || (/^ \d+$/.test(number) && Number(number) >= 2)).toBe(true);
        });
      }),
    );
  });

  it('never changes how anyone is shown when someone joins after them', () => {
    fc.assert(
      fc.property(names, name, (typed, later) => {
        expect(shownNames([...typed, later]).slice(0, typed.length)).toStrictEqual(
          shownNames(typed),
        );
      }),
    );
  });

  it('shows by their name alone everyone whose name nobody before them shares', () => {
    fc.assert(
      fc.property(fc.uniqueArray(name, { selector: sameAs, maxLength: 12 }), (typed) => {
        // No name here is another's with a number after it, so nobody is shown by another's name.
        const plain = typed.filter((one) => !/ \d+$/.test(one));
        expect(shownNames(plain)).toStrictEqual(plain);
      }),
    );
  });
});
