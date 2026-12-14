import { assert, describe, expect, it } from 'vitest';
import { currencyCodeSchema, defaultCurrencyCode } from '../money/currency';
import { MAX_MINOR } from '../money/amount';
import { MAX_ITEMS } from './receiptSeed';
import {
  type RoomMeta,
  type RoomSnapshot,
  itemIdSchema,
  participantIdSchema,
  receiptItemFieldsSchema,
  roomMetaSchema,
} from './roomSnapshot';
import {
  allocateMinor,
  claimedPercent,
  claimProgress,
  computeReceiptMath,
  isClaimed,
  shareItems,
  splitItemMinor,
} from './math';

const ryan = participantIdSchema.parse('p-ryan');
const jameson = participantIdSchema.parse('p-jameson');
const item0 = itemIdSchema.parse('item-0');
const item1 = itemIdSchema.parse('item-1');

/** The id of the participant `makeSnapshot` names `label`. */
function id(label: 'a' | 'b' | 'c') {
  return participantIdSchema.parse(`p-${label}`);
}

describe('receipt currency math', () => {
  it('uses the bank reconciliation rate and allocates tips proportionally', () => {
    const snapshot: RoomSnapshot = {
      ...roomMetaSchema.parse({
        title: 'Test receipt',
        address: '',
        phone: '',
        website: '',
        purchasedAt: '',
        mealType: '',
        cardTipEur: 3,
        cashTipEur: 10,
        bankUsd: 154,
        currency: 'EUR',
        displayCurrency: 'USD',
        rate: 0,
        rateDate: '',
      }),
      copy: 'current',
      whoIsHere: { status: 'online', here: [] },
      participants: [
        { id: ryan, name: 'Ryan', colorIdx: 0 },
        { id: jameson, name: 'Jameson', colorIdx: 1 },
      ],
      items: [
        {
          id: item0,
          ...receiptItemFieldsSchema(defaultCurrencyCode).parse({
            name: 'Meal A',
            en: '',
            eur: 100,
            order: 0,
          }),
          claims: { [ryan]: true },
        },
        {
          id: item1,
          ...receiptItemFieldsSchema(defaultCurrencyCode).parse({
            name: 'Meal B',
            en: '',
            eur: 37,
            order: 1,
          }),
          claims: { [jameson]: true },
        },
      ],
    };

    const result = computeReceiptMath(snapshot);
    expect(result.itemsSubtotal).toBe(137);
    expect(result.cardTotal).toBe(140);
    expect(result.effectiveRate).toBe(1.1);
    expect(result.isEstimatedRate).toBe(false);
    expect(result.perPerson[ryan]?.cardTipShare).toBeCloseTo(3 * (100 / 137));
    expect(result.perPerson[ryan]?.cashTipShare).toBeCloseTo(10 * (100 / 137));
    expect(result.perPerson[ryan]?.converted).toBeCloseTo((100 + 13 * (100 / 137)) * 1.1);
    expect(result.perPerson[jameson]?.converted).toBeCloseTo((37 + 13 * (37 / 137)) * 1.1);
  });

  it('uses the estimated rate when no bank charge is entered', () => {
    const snapshot: RoomSnapshot = {
      ...roomMetaSchema.parse({
        title: 'Test receipt',
        address: '',
        phone: '',
        website: '',
        purchasedAt: '',
        mealType: '',
        cardTipEur: 0,
        cashTipEur: 5,
        bankUsd: 0,
        currency: 'EUR',
        displayCurrency: 'USD',
        rate: 1.085,
        rateDate: '2026-01-02',
      }),
      copy: 'current',
      whoIsHere: { status: 'online', here: [] },
      participants: [{ id: ryan, name: 'Ryan', colorIdx: 0 }],
      items: [
        {
          id: item0,
          ...receiptItemFieldsSchema(defaultCurrencyCode).parse({
            name: 'Meal',
            en: '',
            eur: 10,
            order: 0,
          }),
          claims: { [ryan]: true },
        },
      ],
    };

    const result = computeReceiptMath(snapshot);
    expect(result.effectiveRate).toBe(1.085);
    expect(result.isEstimatedRate).toBe(true);
    expect(result.perPerson[ryan]?.converted).toBeCloseTo(15 * 1.085);
  });
});

/**
 * A receipt in `currency` with these items and claimants, and with `details`, in the form the room
 * stores them, such as `{ rate: 1.05 }`, as are the items' amounts, such as `12` or `'12,50'`.
 * Details it isn't given read as the room's defaults: no tips, bank charge, display currency or
 * rate.
 */
function makeSnapshot(
  currency: string | undefined,
  amounts: readonly (number | string)[],
  claimants: readonly (readonly ('a' | 'b' | 'c')[])[],
  details: Partial<Readonly<Record<keyof RoomMeta, unknown>>> = {},
): RoomSnapshot {
  const labels = ['a', 'b', 'c'] as const;
  const meta = roomMetaSchema.parse({ title: 't', currency, ...details });
  // Each price is read against the receipt's currency, as the room reads it, with one schema.
  const itemFields = receiptItemFieldsSchema(meta.currency);
  return {
    ...meta,
    copy: 'current',
    whoIsHere: { status: 'online', here: [] },
    participants: labels.map((label, colorIdx) => ({ id: id(label), name: label, colorIdx })),
    items: amounts.map((eur, order) => ({
      id: itemIdSchema.parse(`i${order}`),
      ...itemFields.parse({ name: 'x', en: '', eur, order }),
      claims: Object.fromEntries(
        labels.map((label) => [id(label), claimants[order]?.includes(label) === true]),
      ),
    })),
  };
}

describe('integer minor-unit splitting', () => {
  it.each([
    ['JPY', 0, 100, 1],
    ['USD', 2, 1, 0.01],
    ['KWD', 3, 1, 0.001],
  ])('splits %s (%i decimals) exactly across three people', (currency, exp, majorTotal, unit) => {
    const total = majorTotal + unit; // not divisible by 3 in minor units
    const snap = makeSnapshot(currency, [total], [['a', 'b', 'c']]);
    const result = computeReceiptMath(snap);
    const minors = Object.values(result.perPerson).map((p) => p.totalMinor);
    const totalMinor = Math.round(total * 10 ** exp);
    expect(minors.reduce((a, b) => a + b, 0)).toBe(totalMinor);
    expect(Math.max(...minors) - Math.min(...minors)).toBeLessThanOrEqual(1);
    expect(result.exponent).toBe(exp);
  });

  // One currency for each number of decimals iso4217.json gives, from 0 to 4.
  const decimals = [
    ['JPY', 0],
    ['EUR', 2],
    ['KWD', 3],
    ['CLF', 4],
  ] as const;

  it.each(decimals)(
    'splits items and tips at the limit in %s (%i decimals) exactly, in safe integers',
    (currency, exp) => {
      // Each amount is the limit, 10^13 minor units, 1 more than a multiple of 3. Each item's
      // leftover unit goes to the next claimant in turn, so everyone's items come to one amount.
      // Each tip then splits evenly but for one unit: the card tip's goes to the first, and the
      // cash tip's to the next, since its leftover starts where the card tip's ended.
      const limit = MAX_MINOR;
      const third = (limit - 1) / 3;
      const most = limit / 10 ** exp;
      const everyone = ['a', 'b', 'c'] as const;
      const snap = makeSnapshot(currency, [most, most, most], [everyone, everyone, everyone], {
        cardTipEur: most,
        cashTipEur: most,
      });
      const people = Object.values(computeReceiptMath(snap).perPerson).map((p) => [
        p.itemsSubtotalMinor,
        p.cardTipShareMinor,
        p.cashTipShareMinor,
        p.totalMinor,
      ]);
      expect(people).toStrictEqual([
        [limit, third + 1, third, limit + 2 * third + 1],
        [limit, third, third + 1, limit + 2 * third + 1],
        [limit, third, third, limit + 2 * third],
      ]);
      expect(people.flat().every(Number.isSafeInteger)).toBe(true);
    },
  );

  it.each(decimals)(
    'counts 200 items and both tips at the limit in %s (%i decimals) as a safe integer',
    (currency, exp) => {
      // MAX_MINOR's arithmetic: 202 amounts of 10^13 minor units each, 2.02 × 10^15, still a safe
      // integer.
      const limit = MAX_MINOR;
      const most = limit / 10 ** exp;
      const snap = makeSnapshot(
        currency,
        Array.from({ length: MAX_ITEMS }, () => most),
        Array.from({ length: MAX_ITEMS }, () => ['a'] as const),
        { cardTipEur: most, cashTipEur: most },
      );
      const result = computeReceiptMath(snap);
      const a = result.perPerson[id('a')];
      expect([
        a?.itemsSubtotalMinor,
        a?.cardTipShareMinor,
        a?.cashTipShareMinor,
        a?.totalMinor,
      ]).toStrictEqual([200 * limit, limit, limit, 202 * limit]);
      expect(Number.isSafeInteger(a?.totalMinor)).toBe(true);
      expect(result.grandTotal).toBe(202 * most);
    },
  );

  it('distributes remainders deterministically', () => {
    const snap = makeSnapshot('USD', [1], [['a', 'b', 'c']]);
    const first = computeReceiptMath(snap);
    const second = computeReceiptMath(snap);
    expect(Object.values(first.perPerson).map((p) => p.totalMinor)).toEqual(
      (['a', 'b', 'c'] as const).map((label) => second.perPerson[id(label)]?.totalMinor),
    );
  });

  it('allocates tips so totals add up exactly in 3-decimal currencies', () => {
    const snap = makeSnapshot('KWD', [1.001, 2.002, 3.003], [['a'], ['b'], ['c']], {
      cardTipEur: 0.5,
      cashTipEur: 0.001,
    });
    const result = computeReceiptMath(snap);
    const people = Object.values(result.perPerson);
    expect(people.reduce((s, p) => s + p.cardTipShareMinor, 0)).toBe(500);
    expect(people.reduce((s, p) => s + p.cashTipShareMinor, 0)).toBe(1);
    expect(people.reduce((s, p) => s + p.totalMinor, 0)).toBe(1001 + 2002 + 3003 + 501);
  });

  it('counts amounts a device stored past the limit as 0, and a rate past it as none', () => {
    // A device may store any number. Past the limit, each reads as text that doesn't decode.
    const snap = makeSnapshot('EUR', [1e308, 5], [['a'], ['b']], {
      cardTipEur: 1e308,
      cashTipEur: 2,
      displayCurrency: 'USD',
      rate: 1e308,
    });
    const result = computeReceiptMath(snap);
    expect(
      Object.values(result.perPerson).map((p) => [p.itemsSubtotalMinor, p.totalMinor, p.converted]),
    ).toStrictEqual([
      [0, 0, null],
      [500, 700, null],
      [0, 0, null],
    ]);
    expect(result.grandTotal).toBe(7);
  });

  it('counts tips a device stored below 0 as 0, past the limit too', () => {
    // A device may store any number. A tip below 0 reads as text that doesn't decode, as #304 decided.
    const snap = makeSnapshot('EUR', [10, 5], [['a'], ['b']], {
      cardTipEur: -1e308,
      cashTipEur: '-3',
    });
    const result = computeReceiptMath(snap);
    expect(
      Object.values(result.perPerson).map((p) => [
        p.cardTipShareMinor,
        p.cashTipShareMinor,
        p.totalMinor,
      ]),
    ).toStrictEqual([
      [0, 0, 1000],
      [0, 0, 500],
      [0, 0, 0],
    ]);
    expect(result.unassignedTip).toBe(0);
    expect(result.grandTotal).toBe(15);
  });

  it('gives callers readonly totals, which TypeScript refuses to change', () => {
    const result = computeReceiptMath(makeSnapshot('USD', [10], [['a']]));
    const a = result.perPerson[id('a')];
    assert(a !== undefined, 'a has totals');
    // @ts-expect-error A person's totals are readonly to callers.
    a.total = 1;
    // @ts-expect-error So is the record of them.
    result.perPerson[id('b')] = a;
    // @ts-expect-error And the receipt's own totals.
    result.grandTotal = 1;
  });

  it('falls back to USD when the receipt has no currency (legacy rooms)', () => {
    const result = computeReceiptMath(makeSnapshot(undefined, [10.5], [['a']]));
    expect(result.currency).toBe('USD');
    expect(result.perPerson[id('a')]?.totalMinor).toBe(1050);
  });

  it('converts shares using the stored rate and keeps converted totals exact', () => {
    const snap = makeSnapshot('EUR', [10], [['a', 'b', 'c']], {
      displayCurrency: 'JPY',
      rate: 160.5,
      rateDate: '2026-01-02',
    });
    const result = computeReceiptMath(snap);
    expect(result.displayCurrency).toBe('JPY');
    const sum = Object.values(result.perPerson).reduce((s, p) => s + (p.converted ?? 0), 0);
    expect(sum).toBe(1605);
  });

  it('shows no conversion without a rate', () => {
    const snap = makeSnapshot('EUR', [10], [['a']], { displayCurrency: 'JPY' });
    expect(computeReceiptMath(snap).perPerson[id('a')]?.converted).toBeNull();
  });
});

describe('splitting tips by gross charges', () => {
  /** Each person's card and cash tip shares, in minor units, in the order a, b, c. */
  function tipSharesOf(result: ReturnType<typeof computeReceiptMath>) {
    return Object.values(result.perPerson).map((p) => [p.cardTipShareMinor, p.cashTipShareMinor]);
  }

  // The three receipts #295 reported, each of which broke the tip split.
  it('gives the whole tip to the only person with charges when another claims a discount nearly as large', () => {
    const snap = makeSnapshot('EUR', [30, -29.99], [['a'], ['b']], { cardTipEur: 5 });
    const result = computeReceiptMath(snap);
    expect(tipSharesOf(result)).toStrictEqual([
      [500, 0],
      [0, 0],
      [0, 0],
    ]);
    expect(result.unassignedTip).toBe(0);
  });

  it('splits a tip by what each person claims before their coupon', () => {
    const snap = makeSnapshot('EUR', [40, 10, -15], [['a'], ['b'], ['b']], { cardTipEur: 6 });
    const result = computeReceiptMath(snap);
    expect(tipSharesOf(result)).toStrictEqual([
      [480, 0],
      [120, 0],
      [0, 0],
    ]);
    expect(Object.values(result.perPerson).map((p) => p.totalMinor)).toStrictEqual([4480, -380, 0]);
  });

  it('charges the tip to the person with charges when a discount cancels them out', () => {
    const snap = makeSnapshot('EUR', [20, -20], [['a'], ['b']], { cardTipEur: 6 });
    const result = computeReceiptMath(snap);
    expect(tipSharesOf(result)).toStrictEqual([
      [600, 0],
      [0, 0],
      [0, 0],
    ]);
    expect(result.unassignedTip).toBe(0);
    expect(result.grandTotal).toBe(6);
  });

  it('weighs a shared charge by each share, and leaves a free item out', () => {
    // a's share of the 10.01 is 5.01 and b's 5.00; the free item weighs nothing.
    const snap = makeSnapshot('EUR', [10.01, 0], [['a', 'b'], ['c']], {
      cardTipEur: 10.01,
      cashTipEur: 1,
    });
    expect(tipSharesOf(computeReceiptMath(snap))).toStrictEqual([
      [501, 50],
      [500, 50],
      [0, 0],
    ]);
  });

  it('splits the tips evenly among claimers when no one claims a charge, by default', () => {
    // a claims a discount and b a free item; c claims nothing, and the 8.00 charge is unclaimed.
    // The cash tip's leftover cent starts after the card tip's 100 cents, which go round a and b
    // evenly, so it's back at a. c claims nothing, so takes no turn.
    const snap = makeSnapshot('EUR', [-5, 0, 8], [['a'], ['b'], []], {
      cardTipEur: 1,
      cashTipEur: 0.01,
    });
    const result = computeReceiptMath(snap);
    expect(tipSharesOf(result)).toStrictEqual([
      [50, 1],
      [50, 0],
      [0, 0],
    ]);
    expect(result.unassignedTip).toBe(0);
    expect(computeReceiptMath(snap, 'evenAmongClaimers')).toStrictEqual(result);
  });

  it('leaves the tips unassigned when no one claims anything, splitting evenly', () => {
    const snap = makeSnapshot('EUR', [8], [[]], { cardTipEur: 6, cashTipEur: 1.5 });
    const result = computeReceiptMath(snap, 'evenAmongClaimers');
    expect(tipSharesOf(result)).toStrictEqual([
      [0, 0],
      [0, 0],
      [0, 0],
    ]);
    expect(result.unassignedTip).toBe(7.5);
    expect(result.grandTotal).toBe(15.5);
  });

  it('leaves the tips unassigned when no one claims a charge, under the unassigned fallback', () => {
    const snap = makeSnapshot('EUR', [-5, 0, 8], [['a'], ['b'], []], {
      cardTipEur: 1,
      cashTipEur: 0.01,
    });
    const result = computeReceiptMath(snap, 'unassigned');
    expect(tipSharesOf(result)).toStrictEqual([
      [0, 0],
      [0, 0],
      [0, 0],
    ]);
    expect(Object.values(result.perPerson).map((p) => p.totalMinor)).toStrictEqual([-500, 0, 0]);
    expect(result.unassignedTip).toBe(1.01);
  });

  it('leaves the tips unassigned when no one claims anything, under the unassigned fallback', () => {
    const snap = makeSnapshot('EUR', [8], [[]], { cardTipEur: 6 });
    const result = computeReceiptMath(snap, 'unassigned');
    expect(tipSharesOf(result)).toStrictEqual([
      [0, 0],
      [0, 0],
      [0, 0],
    ]);
    expect(result.unassignedTip).toBe(6);
  });

  it('splits by gross charges under the unassigned fallback when someone claims a charge', () => {
    const snap = makeSnapshot('EUR', [20, -20], [['a'], ['b']], { cardTipEur: 6 });
    const result = computeReceiptMath(snap, 'unassigned');
    expect(tipSharesOf(result)).toStrictEqual([
      [600, 0],
      [0, 0],
      [0, 0],
    ]);
    expect(result.unassignedTip).toBe(0);
  });

  it('assigns no tip when there are none, whatever is claimed', () => {
    const snap = makeSnapshot('EUR', [8], [[]]);
    expect(computeReceiptMath(snap).unassignedTip).toBe(0);
  });

  /** A run of `count` items of `minor` minor units each, claimed by `claimant`, or by no one. */
  type ItemRun = readonly [count: number, minor: number, claimant: 'a' | 'b' | null];

  /**
   * A receipt in `currency`, with `exponent` decimals, whose items are `runs`, among the first
   * `participantCount` of makeSnapshot's participants, with `details`.
   */
  function shrunkSnapshot(
    [currency, exponent]: readonly [string | undefined, number],
    participantCount: number,
    runs: readonly ItemRun[],
    details: Partial<Readonly<Record<keyof RoomMeta, unknown>>>,
  ): RoomSnapshot {
    const items = runs.flatMap(([count, minor, claimant]) =>
      Array.from({ length: count }, () => ({
        amount: minor / 10 ** exponent,
        claimants: claimant === null ? [] : [claimant],
      })),
    );
    const snap = makeSnapshot(
      currency,
      items.map(({ amount }) => amount),
      items.map(({ claimants }) => claimants),
      details,
    );
    return { ...snap, participants: snap.participants.slice(0, participantCount) };
  }

  // Found by a local run on #303.
  it.each([
    [
      ['jpy', 0],
      1,
      [
        [2, 0, null],
        [1, -1, 'a'],
      ],
      { cashTipEur: 1, displayCurrency: 'eur', bankUsd: 0.01 },
      [[0, 1]],
    ],
    [
      ['krw', 0],
      2,
      [[1, -1, 'b']],
      { cashTipEur: 1, displayCurrency: 'jpy', bankUsd: 0.01, rate: 0.0001 },
      [
        [0, 0],
        [0, 1],
      ],
    ],
    [
      [undefined, 2],
      1,
      [
        [1, 0, null],
        [1, -1, 'a'],
      ],
      { cardTipEur: 0.01, displayCurrency: 'eur', bankUsd: 0.01 },
      [[1, 0]],
    ],
    [
      ['krw', 0],
      1,
      [
        [1, 0, null],
        [1, -1, 'a'],
      ],
      { cashTipEur: 1, displayCurrency: 'eur', bankUsd: 0.01, rate: 0.0001 },
      [[0, 1]],
    ],
    [
      ['usd', 2],
      1,
      [
        [1, 0, null],
        [1, -1, 'a'],
      ],
      { cashTipEur: 0.01, displayCurrency: 'usd' },
      [[0, 1]],
    ],
    [
      ['eur', 2],
      1,
      [
        [1, MAX_MINOR, null],
        [1, -MAX_MINOR, 'a'],
        [1, MAX_MINOR, null],
        [1, -MAX_MINOR, 'a'],
        [164, MAX_MINOR, null],
        [1, -MAX_MINOR, 'a'],
        [31, MAX_MINOR, null],
      ],
      { cardTipEur: MAX_MINOR / 100, displayCurrency: 'kwd' },
      [[MAX_MINOR, 0]],
    ],
    [
      ['kwd', 3],
      1,
      [
        [199, MAX_MINOR, null],
        [1, -MAX_MINOR, 'a'],
      ],
      { cardTipEur: MAX_MINOR / 1000, displayCurrency: '', rate: 5e-324 },
      [[MAX_MINOR, 0]],
    ],
    [
      ['eur', 2],
      1,
      [[1, -MAX_MINOR, 'a']],
      { cardTipEur: MAX_MINOR / 100, displayCurrency: 'kwd' },
      [[MAX_MINOR, 0]],
    ],
    [
      ['jpy', 0],
      1,
      [
        [75, MAX_MINOR, null],
        [1, -MAX_MINOR, 'a'],
        [2, MAX_MINOR, null],
        [1, -MAX_MINOR, 'a'],
        [2, MAX_MINOR, null],
        [1, -MAX_MINOR, 'a'],
        [118, MAX_MINOR, null],
      ],
      { cardTipEur: MAX_MINOR, displayCurrency: 'jpy', rate: 5e-324 },
      [[MAX_MINOR, 0]],
    ],
  ] as const)(
    'gives the tips of a %j receipt with %i participants, claimed as shrunk to, to whoever claims a discount',
    (currency, participantCount, runs, details, expected) => {
      // Found by the tip properties while tips were split by each person's items net of their
      // discounts: those who claim only discounts weighed nothing, so the tips went to no one.
      const snap = shrunkSnapshot(currency, participantCount, runs, details);
      const result = computeReceiptMath(snap);
      expect(tipSharesOf(result)).toStrictEqual(expected);
      expect(result.unassignedTip).toBe(0);
    },
  );

  // Found by a local run on #303.
  it.each([
    [['jpy', 0], { cashTipEur: 1, displayCurrency: '', rate: 5e-324 }, 1],
    [['cLf', 4], { cashTipEur: MAX_MINOR / 10_000, displayCurrency: 'usd' }, MAX_MINOR / 10_000],
    [
      ['clf', 4],
      { cashTipEur: MAX_MINOR / 10_000, displayCurrency: 'usd', rate: 5e-324 },
      MAX_MINOR / 10_000,
    ],
    [['KWd', 3], { cashTipEur: MAX_MINOR / 1000, displayCurrency: 'usd' }, MAX_MINOR / 1000],
    [['JpY', 0], { cardTipEur: MAX_MINOR, displayCurrency: '' }, MAX_MINOR],
    [
      ['eUR', 2],
      { cardTipEur: MAX_MINOR / 100, displayCurrency: 'usd', rate: 5e-324 },
      MAX_MINOR / 100,
    ],
  ] as const)(
    'counts the tip of a %j receipt with no one in it as unassigned, in the grand total, as shrunk to',
    (currency, details, tip) => {
      // Found by the grand total's balance while `unassignedTip` was left out of it, or out of the
      // grand total: with no participants, no one is charged the tip, which the total still holds.
      const result = computeReceiptMath(shrunkSnapshot(currency, 0, [], details));
      expect(result.perPerson).toStrictEqual({});
      expect(result.unassignedTip).toBe(tip);
      expect(result.grandTotal).toBe(tip);
    },
  );

  it('reads a stored tip of minus one minor unit as unreadable, and charges no one for it, as shrunk to', () => {
    // Found by a local run on #303, while a tip could be negative: the one participant, claiming
    // only a discount, was charged the whole tip, -1 minor unit. A negative tip now reads as
    // unreadable, as #304 decided, and counts as 0.
    const snap = shrunkSnapshot(['clf', 4], 1, [[1, -MAX_MINOR, 'a']], {
      cashTipEur: -0.0001,
      displayCurrency: '',
      rate: 5e-324,
    });
    expect(snap.cashTipEur).toStrictEqual({ kind: 'invalid', raw: '-0.0001' });
    const result = computeReceiptMath(snap);
    expect(tipSharesOf(result)).toStrictEqual([[0, 0]]);
    expect(result.unassignedTip).toBe(0);
    expect(result.grandTotal).toBe(-MAX_MINOR / 10_000);
  });

  it('leaves a card tip unassigned whole when a device stored a cash tip that would cancel it out', () => {
    // #304's case: with no one claiming anything, a card tip of 5 and a cash tip of -5 netted to
    // 0 unassigned, so the unclaimed chip showed nothing. The cash tip now reads as unreadable.
    const snap = makeSnapshot('EUR', [20], [[]], { cardTipEur: 5, cashTipEur: -5 });
    expect(snap.cashTipEur).toStrictEqual({ kind: 'invalid', raw: '-5' });
    const result = computeReceiptMath(snap);
    expect(result.unassignedTip).toBe(5);
    expect(result.grandTotal).toBe(25);
  });
});

describe('splitting tax and service charge by claims', () => {
  /** Each person's tax and service charge parts, in minor units, in the order a, b, c. */
  function addedPartsOf(result: ReturnType<typeof computeReceiptMath>) {
    return Object.values(result.perPerson).map((p) => [p.taxShareMinor, p.serviceChargeShareMinor]);
  }

  it('splits tax and service charge in proportion to what each person claimed', () => {
    // a claims $12.00 and b $4.00 of $16.00, so a pays three quarters of each.
    const snap = makeSnapshot('USD', [12, 4], [['a'], ['b']], { tax: 1.6, serviceCharge: 2 });
    const result = computeReceiptMath(snap);
    expect(addedPartsOf(result)).toStrictEqual([
      [120, 150],
      [40, 50],
      [0, 0],
    ]);
    expect(Object.values(result.perPerson).map((p) => p.totalMinor)).toStrictEqual([1470, 490, 0]);
    expect(result.perPerson[id('a')]?.taxShare).toBe(1.2);
    expect(result.perPerson[id('a')]?.serviceChargeShare).toBe(1.5);
    expect(result.tax).toBe(1.6);
    expect(result.serviceCharge).toBe(2);
    expect(result.unassignedTax).toBe(0);
    expect(result.unassignedServiceCharge).toBe(0);
  });

  it('counts tax and service charge in what went on the card and in the grand total', () => {
    const snap = makeSnapshot('USD', [12, 4], [['a'], ['b']], {
      tax: 1.6,
      serviceCharge: 2,
      cardTipEur: 3,
      cashTipEur: 1,
    });
    const result = computeReceiptMath(snap);
    expect(result.cardTotal).toBe(22.6);
    expect(result.grandTotal).toBe(23.6);
  });

  it('converts at a bank rate worked out over a card total holding the tax and service charge', () => {
    // €16.00 of items, €1.60 tax and €2.40 service charge make €20.00 on the card, charged $22.00.
    const snap = makeSnapshot('EUR', [16], [['a']], {
      tax: 1.6,
      serviceCharge: 2.4,
      displayCurrency: 'USD',
      bankUsd: 22,
    });
    const result = computeReceiptMath(snap);
    expect(result.effectiveRate).toBe(1.1);
    expect(result.perPerson[id('a')]?.converted).toBe(22);
  });

  it('weighs only items priced above zero, so a discount takes nothing off a part', () => {
    // a claims $30.00; b claims $10.00 and a $10.00 coupon, so b's charges are $10.00 of $40.00.
    const snap = makeSnapshot('USD', [30, 10, -10], [['a'], ['b'], ['b']], { tax: 4 });
    expect(addedPartsOf(computeReceiptMath(snap))).toStrictEqual([
      [300, 0],
      [100, 0],
      [0, 0],
    ]);
  });

  it('gives a leftover cent to the largest remainder', () => {
    // a claims $2.00 and b $1.00, so $0.10 of tax splits 6.67 and 3.33 cents.
    const snap = makeSnapshot('USD', [2, 1], [['a'], ['b']], { tax: 0.1 });
    expect(addedPartsOf(computeReceiptMath(snap))).toStrictEqual([
      [7, 0],
      [3, 0],
      [0, 0],
    ]);
  });

  it('leaves tax and service charge unclaimed while nobody has claimed an item', () => {
    const snap = makeSnapshot('USD', [12, 4], [[], []], { tax: 1.6, serviceCharge: 2 });
    const result = computeReceiptMath(snap);
    expect(addedPartsOf(result)).toStrictEqual([
      [0, 0],
      [0, 0],
      [0, 0],
    ]);
    expect(result.unassignedTax).toBe(1.6);
    expect(result.unassignedServiceCharge).toBe(2);
    expect(result.grandTotal).toBe(19.6);
  });

  it('splits them evenly among claimers when nobody claims an item priced above zero', () => {
    // a claims a discount and b a free item; the $8.00 item is unclaimed. The service charge's
    // leftover cent starts after the tax's 100 cents, which go round a and b evenly, so it's at a.
    const snap = makeSnapshot('USD', [-5, 0, 8], [['a'], ['b'], []], {
      tax: 1,
      serviceCharge: 0.01,
    });
    const result = computeReceiptMath(snap);
    expect(addedPartsOf(result)).toStrictEqual([
      [50, 1],
      [50, 0],
      [0, 0],
    ]);
    expect(result.unassignedTax).toBe(0);
  });

  it('leaves them unassigned when nobody claims an item priced above zero, under the unassigned fallback', () => {
    const snap = makeSnapshot('USD', [-5, 8], [['a'], []], { tax: 1, serviceCharge: 2 });
    const result = computeReceiptMath(snap, 'unassigned');
    expect(addedPartsOf(result)).toStrictEqual([
      [0, 0],
      [0, 0],
      [0, 0],
    ]);
    expect(result.unassignedTax).toBe(1);
    expect(result.unassignedServiceCharge).toBe(2);
  });

  it("counts tax and a service charge it can't read as 0", () => {
    const snap = makeSnapshot('USD', [12], [['a']], { tax: '1,60', serviceCharge: 'two dollars' });
    const result = computeReceiptMath(snap);
    expect(addedPartsOf(result)).toStrictEqual([
      [0, 0],
      [0, 0],
      [0, 0],
    ]);
    expect(result.tax).toBe(0);
    expect(result.serviceCharge).toBe(0);
    expect(result.cardTotal).toBe(12);
  });

  it("reads a negative tax or service charge as one it can't read, counting it as 0", () => {
    const snap = makeSnapshot('USD', [12, 4], [['a'], ['b']], { tax: -1.6, serviceCharge: -1 });
    const result = computeReceiptMath(snap);
    expect(addedPartsOf(result)).toStrictEqual([
      [0, 0],
      [0, 0],
      [0, 0],
    ]);
    expect(result.cardTotal).toBe(16);
  });

  it("gives a split's leftover cents in turn from where it starts, round to the first person", () => {
    // a, b and c each claim $1.00. The tax's leftover cent goes to a, so the service charge's two
    // start at b and go to b and c, not back to a.
    const snap = makeSnapshot('USD', [1, 1, 1], [['a'], ['b'], ['c']], {
      tax: 0.01,
      serviceCharge: 0.02,
    });
    expect(addedPartsOf(computeReceiptMath(snap))).toStrictEqual([
      [1, 0],
      [0, 1],
      [0, 1],
    ]);
  });

  it('goes round only the people who claim, so one who claims nothing takes no turn', () => {
    // a and c each claim 10.00 and b nothing. The tax's 4 cents split evenly; the service charge's
    // leftover cent goes to a, and the card tip's to c, so a and c each pay 3 cents.
    const snap = makeSnapshot('EUR', [10, 10], [['a'], ['c']], {
      tax: 0.04,
      serviceCharge: 0.01,
      cardTipEur: 0.01,
    });
    const people = Object.values(computeReceiptMath(snap).perPerson).map((p) => [
      p.taxShareMinor,
      p.serviceChargeShareMinor,
      p.cardTipShareMinor,
    ]);
    expect(people).toStrictEqual([
      [2, 1, 0],
      [0, 0, 0],
      [2, 0, 1],
    ]);
  });

  it("starts each split's leftover cents where the last one's ended, so equal claims even out", () => {
    // a, b and c each claim $1.00. The tax's 1 leftover cent goes to a, the service charge's 1 to
    // b, the card tip's 2 to c and a, and the cash tip's 1 to b: everyone gets 1 or 2 cents more.
    const snap = makeSnapshot('USD', [1, 1, 1], [['a'], ['b'], ['c']], {
      tax: 0.01,
      serviceCharge: 0.01,
      cardTipEur: 0.02,
      cashTipEur: 0.01,
    });
    const people = Object.values(computeReceiptMath(snap).perPerson).map((p) => [
      p.taxShareMinor,
      p.serviceChargeShareMinor,
      p.cardTipShareMinor,
      p.cashTipShareMinor,
    ]);
    expect(people).toStrictEqual([
      [1, 0, 1, 0],
      [0, 1, 0, 1],
      [0, 0, 1, 0],
    ]);
  });
});

describe('choosing the display currency and rate', () => {
  it('shows a bank charge in USD at the bank rate when no display currency is set', () => {
    const snap = makeSnapshot('EUR', [100], [['a']], { bankUsd: 110, rate: 1.05 });
    const result = computeReceiptMath(snap);
    expect(result.displayCurrency).toBe('USD');
    expect(result.effectiveRate).toBe(1.1);
    expect(result.isEstimatedRate).toBe(false);
    expect(result.perPerson[id('a')]?.converted).toBe(110);
  });

  it('converts nothing without a display currency or a bank charge, even with a stored rate', () => {
    const snap = makeSnapshot('EUR', [100], [['a']], { rate: 1.05 });
    const result = computeReceiptMath(snap);
    expect(result.displayCurrency).toBeNull();
    expect(result.effectiveRate).toBeNull();
    expect(result.isEstimatedRate).toBe(true);
    expect(result.perPerson[id('a')]?.converted).toBeNull();
  });

  it('converts nothing when the display currency is the receipt currency, in any case', () => {
    const snap = makeSnapshot('EUR', [100], [['a']], { displayCurrency: 'eur', rate: 1.05 });
    const result = computeReceiptMath(snap);
    expect(result.displayCurrency).toBeNull();
    expect(result.effectiveRate).toBeNull();
    expect(result.perPerson[id('a')]?.converted).toBeNull();
  });

  it('shows a bank charge in USD at the bank rate when the display currency is the receipt currency', () => {
    const snap = makeSnapshot('EUR', [100], [['a']], {
      displayCurrency: 'EUR',
      bankUsd: 110,
      rate: 1.05,
    });
    const result = computeReceiptMath(snap);
    expect(result.displayCurrency).toBe('USD');
    expect(result.effectiveRate).toBe(1.1);
    expect(result.isEstimatedRate).toBe(false);
    expect(result.perPerson[id('a')]?.converted).toBe(110);
  });

  it('falls back to the stored rate when a bank charge is entered but nothing went on the card', () => {
    const snap = makeSnapshot('EUR', [], [], { displayCurrency: 'USD', bankUsd: 110, rate: 1.05 });
    const result = computeReceiptMath(snap);
    expect(result.displayCurrency).toBe('USD');
    expect(result.effectiveRate).toBe(1.05);
    expect(result.isEstimatedRate).toBe(true);
  });
});

describe("amounts that don't decode", () => {
  /** Each person's items, card tip and cash tip, in minor units, and the receipt's totals. */
  function totalsOf(snap: RoomSnapshot) {
    const result = computeReceiptMath(snap);
    return {
      people: Object.values(result.perPerson).map((person) => [
        person.itemsSubtotalMinor,
        person.cardTipShareMinor,
        person.cashTipShareMinor,
        person.totalMinor,
      ]),
      itemsSubtotal: result.itemsSubtotal,
      cardTotal: result.cardTotal,
      grandTotal: result.grandTotal,
    };
  }

  it('counts a card tip it cannot read as 0', () => {
    const snap = makeSnapshot('EUR', [10, 5], [['a'], ['b']], { cardTipEur: '3,00' });
    expect(totalsOf(snap)).toStrictEqual({
      people: [
        [1000, 0, 0, 1000],
        [500, 0, 0, 500],
        [0, 0, 0, 0],
      ],
      itemsSubtotal: 15,
      cardTotal: 15,
      grandTotal: 15,
    });
  });

  it('counts a cash tip it cannot read as 0', () => {
    const snap = makeSnapshot('EUR', [10, 5], [['a'], ['b']], { cashTipEur: '3,00' });
    expect(totalsOf(snap)).toStrictEqual({
      people: [
        [1000, 0, 0, 1000],
        [500, 0, 0, 500],
        [0, 0, 0, 0],
      ],
      itemsSubtotal: 15,
      cardTotal: 15,
      grandTotal: 15,
    });
  });

  it.each([
    ['a card tip', { cardTipEur: '3,00', cashTipEur: 1 }, ['card']],
    ['a cash tip', { cardTipEur: 1, cashTipEur: 'three euros' }, ['cash']],
    ['both tips, card first', { cashTipEur: '-5', cardTipEur: 'about 3' }, ['card', 'cash']],
  ] as const)('names %s it cannot read', (_, details, unreadable) => {
    const result = computeReceiptMath(makeSnapshot('EUR', [10], [['a']], details));
    expect(result.unreadableTips).toStrictEqual(unreadable);
  });

  it.each([
    ['readable', { cardTipEur: 3, cashTipEur: 0 }],
    ['blank', { cardTipEur: '', cashTipEur: '' }],
  ] as const)('names no tip as unreadable when both are %s', (_, details) => {
    const result = computeReceiptMath(makeSnapshot('EUR', [10], [['a']], details));
    expect(result.unreadableTips).toStrictEqual([]);
  });

  it('counts an item price it cannot read as 0 in the totals', () => {
    const snap = makeSnapshot('EUR', [10, '4,50'], [['a'], ['b']], { cardTipEur: 1 });
    expect(totalsOf(snap)).toStrictEqual({
      people: [
        [1000, 100, 0, 1100],
        [0, 0, 0, 0],
        [0, 0, 0, 0],
      ],
      itemsSubtotal: 10,
      cardTotal: 11,
      grandTotal: 11,
    });
  });

  it("gives each claimant of an item whose price it can't read a share of 0", () => {
    const snap = makeSnapshot('EUR', ['4,50'], [['a', 'b']]);
    const [item] = snap.items;
    const [a, b] = snap.participants;
    assert(item !== undefined && a !== undefined && b !== undefined, 'an item two people share');
    expect(splitItemMinor(item, 0, snap.participants, snap.currency)).toStrictEqual([
      { participant: a, minor: 0 },
      { participant: b, minor: 0 },
    ]);
  });

  it('does not show the totals in USD for a bank charge it cannot read', () => {
    const result = computeReceiptMath(makeSnapshot('EUR', [100], [['a']], { bankUsd: '110,00' }));
    expect(result.displayCurrency).toBeNull();
    expect(result.effectiveRate).toBeNull();
    expect(result.perPerson[id('a')]?.converted).toBeNull();
  });

  it('converts at the stored rate, not a bank rate, when it cannot read the bank charge', () => {
    const snap = makeSnapshot('EUR', [100], [['a']], {
      displayCurrency: 'USD',
      bankUsd: '110,00',
      rate: 1.05,
    });
    const result = computeReceiptMath(snap);
    expect(result.effectiveRate).toBe(1.05);
    expect(result.isEstimatedRate).toBe(true);
    expect(result.perPerson[id('a')]?.converted).toBe(105);
  });
});

describe('allocateMinor', () => {
  it('gives the leftover unit to the largest remainder, not the first or the largest share', () => {
    // 5 split 2:1 is 3⅓ and 1⅔: the floors give out 4, and the ⅔ beats the ⅓ to the last unit.
    expect(allocateMinor(5, [2, 1])).toStrictEqual([3, 2]);
  });

  it('gives units left over after a tie to the earliest weights', () => {
    // 2 split three ways is ⅔ each: the floors give out nothing, and the first two take a unit.
    expect(allocateMinor(2, [1, 1, 1])).toStrictEqual([1, 1, 0]);
  });

  it('gives a unit left over after the largest remainder to the earlier of two tied weights', () => {
    // 3 split 3:1:2:1 is 9⁄7, 3⁄7, 6⁄7 and 3⁄7: the floors give out 1, the 6⁄7 takes the first
    // leftover unit, and the two 3⁄7 tie for the last, which goes to the earlier one.
    expect(allocateMinor(3, [3, 1, 2, 1])).toStrictEqual([1, 1, 1, 0]);
  });

  it('gives a unit left over after one tied group to the earliest weight of the next', () => {
    // 5 split 1:3:1:3:1 is 5⁄9, 1⅔, 5⁄9, 1⅔ and 5⁄9: the floors give out 2, the two ⅔ take two of
    // the three leftover units, and the first 5⁄9 takes the last.
    expect(allocateMinor(5, [1, 3, 1, 3, 1])).toStrictEqual([1, 2, 0, 2, 0]);
  });

  it('gives every share 0 when the weights add up to 0', () => {
    expect(allocateMinor(100, [0, 0])).toStrictEqual([0, 0]);
  });

  it('rounds a negative weight’s share down, below zero, as a discount line can make one', () => {
    // 1 split 3:−1 is 3⁄2 and −1⁄2: the floors 1 and −1 give out 0, the remainders are ½ each, and
    // the leftover unit goes to the first.
    expect(allocateMinor(1, [3, -1])).toStrictEqual([2, -1]);
  });

  it('gives a unit to the earliest weight when remainders tie exactly but compute unequal', () => {
    // 2 split 4:1:1 is 8⁄6, 2⁄6 and 2⁄6: the floors give out 1, and the remainders are 2⁄6 each, so
    // the last unit goes to the first. In floating point 8⁄6 − 1 is 0.33333333333333326, below 2⁄6.
    expect(allocateMinor(2, [4, 1, 1])).toStrictEqual([2, 0, 0]);
  });

  it('gives a unit to the earlier of two exactly tied remainders, not the larger weight', () => {
    // 2 split 1:3:10 is 2⁄14, 6⁄14 and 20⁄14: the floors give out 1, and 6⁄14 and 20⁄14 − 1 tie at
    // 6⁄14, so the last unit goes to the second weight.
    expect(allocateMinor(2, [1, 3, 10])).toStrictEqual([0, 1, 1]);
  });

  it('gives a unit to the earlier of two exactly tied remainders, not the smaller share', () => {
    // 2 split 1:7:2 is 2⁄10, 14⁄10 and 4⁄10: the floors give out 1, and 14⁄10 − 1 and 4⁄10 tie at
    // 4⁄10, so the last unit goes to the second weight.
    expect(allocateMinor(2, [1, 7, 2])).toStrictEqual([0, 2, 0]);
  });

  it('gives the units left over after three exactly tied remainders to the first two', () => {
    // Found by a local run on #284.
    // 21 split 20:8:8 is 420⁄36, 168⁄36 and 168⁄36: the floors 11, 4 and 4 give out 19, and the
    // remainders are 24⁄36 each, so the two leftover units go to the first two.
    expect(allocateMinor(21, [20, 8, 8])).toStrictEqual([12, 5, 4]);
  });

  it('ranks remainders exactly when total times weight passes the largest safe integer', () => {
    // Found by a local run on #284.
    // The weights add up to 1188582676162001. Each total × weight divided by that sum, as floor
    // and remainder:
    //   3899581450205444 × 1125693144423857 → 3693249272985702 r 328644156167806
    //   3899581450205444 × 14               → 45               r 1107919875586171
    //   3899581450205444 × 62889531738125   → 206332177219679  r 460016888134821
    //   3899581450205444 × 5                → 16               r 480584432435204
    // The floors give out all but 2, which go to the two largest remainders: the second and fourth.
    expect(
      allocateMinor(3899581450205444, [1125693144423857, 14, 62889531738125, 5]),
    ).toStrictEqual([3693249272985702, 46, 206332177219679, 17]);
  });

  it('gives the leftover unit to the larger of two remainders past the largest safe integer', () => {
    // Found by a local run on #284.
    // The weights add up to 1246367975458113. Each total × weight divided by that sum:
    //   5308366602582296 × 890204855231438 → 3791443470962308 r 519916265616844
    //   5308366602582296 × 356163120226675 → 1516923131619987 r 726451709841269
    // The floors give out all but 1, which goes to the larger remainder: the second.
    expect(allocateMinor(5308366602582296, [890204855231438, 356163120226675])).toStrictEqual([
      3791443470962308, 1516923131619988,
    ]);
  });

  it('splits a total exactly when the weights divide it and total times weight passes the largest safe integer', () => {
    // Found by a local run on #284.
    // 9007199254740862 is 7 × 1286742750677266, so 1:6 splits it into 1286742750677266 and
    // 6 × 1286742750677266 = 7720456504063596, with nothing left over.
    expect(allocateMinor(9007199254740862, [1, 6])).toStrictEqual([
      1286742750677266, 7720456504063596,
    ]);
  });

  it('gives a single weight the whole total when total times weight passes the largest safe integer', () => {
    // Found by a local run on #284.
    // One part takes all of it: 8654541200385956 × 7 ⁄ 7 is 8654541200385956, remainder 0.
    expect(allocateMinor(8654541200385956, [7])).toStrictEqual([8654541200385956]);
  });

  it('gives the leftover unit to the larger remainder, the first, past the largest safe integer', () => {
    // Found by a local run on #284.
    // The weights add up to 1365711144674465. Each total × weight divided by that sum:
    //   8650609560838499 × 431726766198746 → 2734619034128899 r 945738438458219
    //   8650609560838499 × 933984378475719 → 5915990526709599 r 419972706216246
    // The floors give out all but 1, which goes to the larger remainder: the first.
    expect(allocateMinor(8650609560838499, [431726766198746, 933984378475719])).toStrictEqual([
      2734619034128900, 5915990526709599,
    ]);
  });

  it('gives the leftover unit to the larger remainder when small weights split a large total', () => {
    // Found by a local run on #284.
    // 3089007436722132 split 16:6 is 49424118987554112⁄22 and 18534044620332792⁄22: floors
    // 2246550863070641 r 10 and 842456573651490 r 12. The floors give out all but 1, which goes
    // to the larger remainder, 12⁄22: the second.
    expect(allocateMinor(3089007436722132, [16, 6])).toStrictEqual([
      2246550863070641, 842456573651491,
    ]);
  });

  it('gives every share NaN when the total is too large for a number', () => {
    expect(allocateMinor(Number.POSITIVE_INFINITY, [1, 1])).toStrictEqual([Number.NaN, Number.NaN]);
  });

  it('gives every share NaN when one weight is too large for a number', () => {
    expect(allocateMinor(1, [1, Number.POSITIVE_INFINITY])).toStrictEqual([Number.NaN, Number.NaN]);
  });
});

describe('splitItemMinor', () => {
  const snap = makeSnapshot(
    'USD',
    [1, 1, 1, 0],
    [['a', 'b', 'c'], ['a', 'b', 'c'], ['b', 'c'], []],
  );
  const [a, b, c] = snap.participants;
  assert(a !== undefined && b !== undefined && c !== undefined, 'the receipt has three people');
  function split(itemIndex: number) {
    const item = snap.items[itemIndex];
    assert(item !== undefined, `the receipt has an item ${itemIndex}`);
    return splitItemMinor(item, itemIndex, snap.participants, snap.currency);
  }

  it("gives the leftover cent of an item that doesn't divide evenly to its first claimant", () => {
    expect(split(0)).toEqual([
      { participant: a, minor: 34 },
      { participant: b, minor: 33 },
      { participant: c, minor: 33 },
    ]);
  });

  it("gives the next item's leftover cent to the next claimant", () => {
    expect(split(1)).toEqual([
      { participant: a, minor: 33 },
      { participant: b, minor: 34 },
      { participant: c, minor: 33 },
    ]);
  });

  it("splits only between an item's claimants, in the participants' order", () => {
    expect(split(2)).toEqual([
      { participant: b, minor: 50 },
      { participant: c, minor: 50 },
    ]);
  });

  it('gives no shares of an item no one claims', () => {
    expect(split(3)).toEqual([]);
  });

  it('adds up to the subtotals computeReceiptMath charges', () => {
    const { perPerson } = computeReceiptMath(snap);
    expect([
      perPerson[id('a')]?.itemsSubtotalMinor,
      perPerson[id('b')]?.itemsSubtotalMinor,
      perPerson[id('c')]?.itemsSubtotalMinor,
    ]).toEqual([34 + 33, 33 + 34 + 50, 33 + 33 + 50]);
  });
});

describe('shareItems', () => {
  const snap = makeSnapshot(
    'USD',
    [1, 1, 1, 0.1],
    [['a', 'b', 'c'], ['a', 'b', 'c'], ['b', 'c'], []],
  );
  const [a, b, c] = snap.participants;
  assert(a !== undefined && b !== undefined && c !== undefined, 'the receipt has three people');
  const [first, second, third, fourth] = snap.items;
  assert(
    first !== undefined && second !== undefined && third !== undefined && fourth !== undefined,
    'the receipt has four items',
  );

  it("gives each item its claimants' shares, the leftover cent turning with the item's place", () => {
    expect(shareItems(snap.items, snap.participants, snap.currency)).toStrictEqual([
      {
        item: first,
        shares: [
          { participant: a, minor: 34 },
          { participant: b, minor: 33 },
          { participant: c, minor: 33 },
        ],
      },
      {
        item: second,
        shares: [
          { participant: a, minor: 33 },
          { participant: b, minor: 34 },
          { participant: c, minor: 33 },
        ],
      },
      {
        item: third,
        shares: [
          { participant: b, minor: 50 },
          { participant: c, minor: 50 },
        ],
      },
      { item: fourth, shares: [] },
    ]);
  });

  it('gives no share to someone no longer in the room', () => {
    const gone = participantIdSchema.parse('p-gone');
    const items = [{ ...third, claims: { ...third.claims, [gone]: true } }];
    expect(shareItems(items, snap.participants, snap.currency)).toStrictEqual([
      {
        item: items[0],
        shares: [
          { participant: b, minor: 50 },
          { participant: c, minor: 50 },
        ],
      },
    ]);
  });
});

describe('isClaimed', () => {
  const snap = makeSnapshot('USD', [1, 1], [['b'], []]);
  const [claimedByB, unclaimed] = snap.items;
  assert(claimedByB !== undefined && unclaimed !== undefined, 'the receipt has two items');

  it('counts an item a participant claims as claimed', () => {
    expect(isClaimed(claimedByB, snap.participants)).toBe(true);
  });

  it('counts an item no one claims as unclaimed', () => {
    expect(isClaimed(unclaimed, snap.participants)).toBe(false);
  });

  it('counts an item whose only claim is off as unclaimed', () => {
    expect(isClaimed({ ...unclaimed, claims: { [id('a')]: false } }, snap.participants)).toBe(
      false,
    );
  });

  it('counts an item claimed only by someone no longer in the room as unclaimed', () => {
    const gone = participantIdSchema.parse('p-gone');
    expect(isClaimed({ ...unclaimed, claims: { [gone]: true } }, snap.participants)).toBe(false);
  });
});

describe('claimProgress', () => {
  function unclaimedOf(snap: RoomSnapshot) {
    return claimProgress(snap.items, snap.participants, snap.currency)?.unclaimed;
  }

  it('adds up the items no participant claims, leaving out a claim by someone who left', () => {
    const snap = makeSnapshot('USD', [10, 4, 2.5], [['a'], [], []]);
    const gone = participantIdSchema.parse('p-gone');
    const [first, second, third] = snap.items;
    assert(first !== undefined && second !== undefined && third !== undefined, 'three items');
    expect(
      unclaimedOf({ ...snap, items: [first, second, { ...third, claims: { [gone]: true } }] }),
    ).toBe(6.5);
  });

  it("doesn't take an unclaimed discount off the unclaimed charges", () => {
    // Pizza €20 claimed, Drinks €10 unclaimed, Coupon −€20 unclaimed.
    const snap = makeSnapshot('EUR', [20, 10, -20], [['a'], [], []]);
    expect(unclaimedOf(snap)).toBe(10);
  });

  it('is nothing while only a discount is unclaimed', () => {
    const snap = makeSnapshot('EUR', [10, -3], [['a'], []]);
    expect(unclaimedOf(snap)).toBe(0);
  });

  it('counts the items no participant claims, free items and discounts included', () => {
    const snap = makeSnapshot('EUR', [20, 0, -5, 3], [['a'], [], [], ['b']]);
    expect(claimProgress(snap.items, snap.participants, snap.currency)?.unclaimedItems).toBe(2);
  });

  it('is none with no items', () => {
    expect(claimProgress([], [], currencyCodeSchema.decode('EUR'))).toBeNull();
  });

  it('is nothing when every item is claimed', () => {
    const snap = makeSnapshot('USD', [10, 4], [['a'], ['b', 'c']]);
    expect(unclaimedOf(snap)).toBe(0);
  });

  it('rounds each item to whole yen before adding, as the items subtotal does', () => {
    // Two items at ¥1.5 each round to ¥2, so they come to ¥4, not ¥3.
    const snap = makeSnapshot('JPY', [1.5, 1.5], [[], []]);
    expect(computeReceiptMath(snap).itemsSubtotal).toBe(4);
    expect(unclaimedOf(snap)).toBe(4);
  });
});

/**
 * `total` minor units of a currency with `exponent` decimals as item amounts: `MAX_MINOR` each and
 * one of what's left.
 */
function inItemsAtLimit(total: number, exponent: number) {
  const whole = Math.floor(total / MAX_MINOR);
  return [...Array.from({ length: whole }, () => MAX_MINOR), total - whole * MAX_MINOR]
    .filter((minor) => minor > 0)
    .map((minor) => minor / 10 ** exponent);
}

describe('claimedPercent', () => {
  function percentOf(
    amounts: readonly number[],
    claimants: readonly (readonly ('a' | 'b' | 'c')[])[],
    currency = 'EUR',
  ) {
    const snap = makeSnapshot(currency, amounts, claimants);
    return claimedPercent(snap.items, snap.participants, snap.currency);
  }

  it('is the claimed share of the total, rounded down', () => {
    expect(percentOf([12, 4], [['a'], []])).toBe(75);
    expect(percentOf([2, 1], [['a'], []])).toBe(66);
  });

  it('rounds down exactly when the claimed charges times 100 pass the safe integers', () => {
    // Found in review: 127 items within EUR's limit, €12,650,581,770,062 charged and
    // €7,463,843,244,336.58 claimed, exactly 59%. Counted in floating point, 100 times the claimed
    // cents rounds, and the percent came out 58.
    const limit = 100_000_000_000;
    const claimed = [...Array.from({ length: 74 }, () => limit), 63_843_244_336.58];
    const unclaimed = [...Array.from({ length: 51 }, () => limit), 86_738_525_725.42];
    expect(
      percentOf(
        [...claimed, ...unclaimed],
        [...claimed.map(() => ['a'] as const), ...unclaimed.map(() => [])],
      ),
    ).toBe(59);
  });

  // Found by a local run on #294.
  it.each([
    ['CLF', 4, 49, 8_087_936_091_973],
    ['EUR', 2, 21, 19_996_695_250_197],
    ['EUR', 2, 37, 19_999_999_992_906],
    ['EUR', 2, 37, 19_999_999_992_914],
    ['EUR', 2, 45, 10_996_695_250_209],
    ['EUR', 2, 53, 7_893_273_032_585],
    ['EUR', 2, 85, 4_320_339_920_741],
    ['EUR', 2, 93, 10_997_802_734_314],
    ['JPY', 0, 19, 18_976_067_667_699],
    ['JPY', 0, 31, 13_673_268_436_923],
    ['JPY', 0, 35, 10_331_600_372_627],
    ['JPY', 0, 45, 19_817_781_029_826],
    ['JPY', 0, 93, 3_920_727_525_793],
    ['KWD', 3, 23, 19_899_855_320_751],
    ['KWD', 3, 45, 8_006_745_638_153],
    ['KWD', 3, 45, 19_999_999_992_914],
    ['KWD', 3, 95, 16_082_789_633_116],
  ])(
    'gives %s (%i decimals) at exactly %i percent claimed of 100 × %i minor units, as shrunk to',
    (currency, exponent, percent, unit) => {
      // Found by the property while 100 times the claimed charges was counted in floating point:
      // `percent` times `unit` minor units claimed of 100 times `unit`, in items at the limit and
      // one of what's left. Rounded in floating point, 100 times the claimed charges fell short, so
      // the percent came out one less.
      const claimed = inItemsAtLimit(percent * unit, exponent);
      const unclaimed = inItemsAtLimit((100 - percent) * unit, exponent);
      expect(
        percentOf(
          [...claimed, ...unclaimed],
          [...claimed.map(() => ['a'] as const), ...unclaimed.map(() => [])],
          currency,
        ),
      ).toBe(percent);
    },
  );

  // Found by a local run on #294.
  it.each([
    ['bhd', 3, 0, 'a'],
    ['jpy', 0, -0, 'a'],
    [undefined, 2, 0, 'b'],
    ['usd', 2, -0, 'b'],
    ['kwd', 3, 0, 'a'],
    [undefined, 2, 0, 'a'],
    ['kwd', 3, -10_000_000_000, 'b'],
    ['jpy', 0, -10_000_000_000_000, 'a'],
    [undefined, 2, -100_000_000_000, 'a'],
    ['krw', 0, 0, 'a'],
  ] as const)(
    'stays at 99 with the currency written as %s (%i decimals), one unit claimed and %d unclaimed, as shrunk to',
    (currency, exponent, unclaimed, claimant) => {
      // Found by the property while the percent wasn't capped: the one priced item is claimed, so
      // the claimed share is 100%, but an item, free or a discount, is still unclaimed.
      // No currency written means USD, so the receipt is read as the property read it.
      const snap = makeSnapshot(currency, [unclaimed, 1 / 10 ** exponent], [[], [claimant]]);
      expect(claimedPercent(snap.items, snap.participants, snap.currency)).toBe(99);
    },
  );

  it('stays at 99 while a few cents of the total are unclaimed', () => {
    expect(percentOf([9.96, 0.04], [['a'], []])).toBe(99);
  });

  it('stays at 99 while a free item is unclaimed, though all the money is claimed', () => {
    expect(percentOf([10, 0], [['a'], []])).toBe(99);
  });

  it('is 100 once every item is claimed', () => {
    expect(percentOf([10, 4], [['a'], ['b', 'c']])).toBe(100);
  });

  it('is 0 while a discount someone claimed is all that is claimed', () => {
    expect(percentOf([10, -3], [[], ['a']])).toBe(0);
  });

  it('leaves a discount out of both the claimed amount and the total', () => {
    // Pizza €20 claimed, Drinks €10 unclaimed, Coupon −€20 unclaimed: €20 of the €30 charged.
    expect(percentOf([20, 10, -20], [['a'], [], []])).toBe(66);
  });

  it('stays at 99 while only a discount is unclaimed', () => {
    expect(percentOf([10, -3], [['a'], []])).toBe(99);
  });

  it('counts in whole units of a currency with no minor unit', () => {
    expect(percentOf([1.5, 1.5], [['a'], []], 'JPY')).toBe(50);
  });

  it('counts an amount that rounds to no yen as free, measuring the share of items claimed', () => {
    expect(percentOf([0.4, 0.2, 0.2], [['a'], [], []], 'JPY')).toBe(33);
  });

  it('measures the share of items claimed when every item is free', () => {
    expect(percentOf([0, 0, 0], [['a'], [], []])).toBe(33);
  });

  it('measures the claimed share of the charges when a discount takes the total below zero', () => {
    expect(percentOf([5, 2, -10], [['a'], [], []])).toBe(71);
    expect(percentOf([5, -10], [['a'], ['b']])).toBe(100);
  });

  it('measures the share of items claimed when every item is free or a discount', () => {
    expect(percentOf([0, -10], [['a'], []])).toBe(50);
    expect(percentOf([-5, -10, 0], [[], ['b'], []])).toBe(33);
  });

  it('is null when there are no items', () => {
    expect(percentOf([], [])).toBeNull();
  });
});
