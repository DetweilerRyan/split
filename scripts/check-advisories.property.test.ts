import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import {
  type Advisory,
  type Allowed,
  check,
  MAX_DAYS,
  parseAllowList,
} from './check-advisories.ts';

/** A real calendar date, from 2000 to 2099, as YYYY-MM-DD. */
const day = fc
  .integer({ min: 0, max: 36_524 })
  .map((offset) => Temporal.PlainDate.from('2000-01-01').add({ days: offset }).toString());

/** Days from an entry's adding to its expiry: any, near the limits, or on either side of each. */
const span = fc.oneof(
  fc.integer({ min: -400, max: 400 }),
  fc.integer({ min: -2, max: MAX_DAYS + 2 }),
  fc.constantFrom(0, 1, MAX_DAYS, MAX_DAYS + 1),
);

/** How an advisory's package stands against the allow list, which the generator records. */
type Standing = 'unallowed' | 'allowed' | 'expired';

/**
 * Distinct advisories, each in its own package, with how each stands, and a stale entry or none,
 * for an advisory npm audit doesn't report. `today` is fixed, so the generator knows each answer.
 */
const today = '2026-12-16';

/**
 * An allow-list entry for `id` in `name`, added the most days before it expires that's allowed,
 * so an entry that expires within that many days of today was added on or before today.
 */
function entryFor(id: string, name: string, expires: string): Allowed {
  return {
    id,
    package: name,
    reason: 'Generated.',
    added: Temporal.PlainDate.from(expires).subtract({ days: MAX_DAYS }).toString(),
    expires,
  };
}

/** How many of `standings` are `standing`. */
function count(standings: readonly Standing[], standing: Standing): number {
  return standings.filter((s) => s === standing).length;
}
const scenario = fc
  .record({
    standings: fc.array(fc.constantFrom<Standing>('unallowed', 'allowed', 'expired'), {
      maxLength: 6,
    }),
    shipped: fc.array(fc.boolean(), { minLength: 6, maxLength: 6 }),
    stale: fc.boolean(),
    // How far from today an expiry falls: after it for an allowed entry, on or before it for an
    // expired one.
    distance: fc.integer({ min: 0, max: MAX_DAYS - 1 }),
  })
  .map(({ standings, shipped, stale, distance }) => {
    const advisories: Advisory[] = standings.map((_, index) => ({
      id: `GHSA-aaaa-bbbb-${String(index).padStart(4, '0')}`,
      package: `package-${index}`,
      severity: index % 2 === 0 ? 'high' : 'critical',
      title: `Advisory ${index}`,
      url: `https://github.com/advisories/GHSA-aaaa-bbbb-${String(index).padStart(4, '0')}`,
    }));
    const after = Temporal.PlainDate.from(today)
      .add({ days: distance + 1 })
      .toString();
    const onOrBefore = Temporal.PlainDate.from(today).subtract({ days: distance }).toString();
    const entries = advisories.flatMap((advisory, index) =>
      standings[index] === 'unallowed'
        ? []
        : [
            entryFor(
              advisory.id,
              advisory.package,
              standings[index] === 'allowed' ? after : onOrBefore,
            ),
          ],
    );
    const staleEntry = entryFor('GHSA-zzzz-zzzz-zzzz', 'gone', after);
    return {
      standings,
      advisories,
      shipping: advisories.filter((_, index) => shipped[index] === true),
      entries: stale ? [...entries, staleEntry] : entries,
      stale,
    };
  });

describe('check', () => {
  it('fails on each unallowed advisory and expired entry, lists each allowed one, and fails on a stale entry', () => {
    fc.assert(
      fc.property(scenario, ({ standings, advisories, shipping, entries, stale }) => {
        const { errors, allowed } = check(advisories, shipping, entries, today);
        const unallowed = errors.filter((error) => error.includes(' advisory GHSA-'));
        expect(unallowed).toHaveLength(count(standings, 'unallowed'));
        expect(errors.filter((error) => error.includes(' expired on '))).toHaveLength(
          count(standings, 'expired'),
        );
        expect(allowed).toHaveLength(count(standings, 'allowed'));
        expect(errors.filter((error) => error.includes('no longer reports'))).toHaveLength(
          stale ? 1 : 0,
        );
        expect(errors.filter((error) => error.startsWith('Update each package'))).toHaveLength(
          count(standings, 'unallowed') > 0 ? 1 : 0,
        );
        const ships = new Set(shipping.map((advisory) => advisory.package));
        for (const error of unallowed) {
          const name = /\bin (package-\d+), /.exec(error)?.[1] ?? '';
          expect(error.includes(', which ships: ')).toBe(ships.has(name));
        }
      }),
    );
  });
});

describe('parseAllowList', () => {
  it(`accepts an entry exactly when it expires 1 to ${MAX_DAYS} days after it was added`, () => {
    fc.assert(
      fc.property(day, span, (added, days) => {
        const expires = Temporal.PlainDate.from(added).add({ days }).toString();
        const entry = { id: 'GHSA-37g9-w4hg-h9qr', package: 'ws', reason: 'r', added, expires };
        const result = parseAllowList(JSON.stringify([entry]));
        expect('entries' in result).toBe(days >= 1 && days <= MAX_DAYS);
      }),
    );
  });
});
