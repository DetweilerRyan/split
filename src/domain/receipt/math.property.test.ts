import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { MAX_MINOR, MAX_RATE, maxAmount } from '@/domain/money/amount';
import { currencyCodeSchema, toMinor } from '@/domain/money/currency';
import type { DeepReadonly } from '@/utils/types/deepReadonly';

import {
  type PersonTotal,
  allocateMinor,
  claimedPercent,
  claimProgress,
  computeReceiptMath,
  isClaimed,
  shareItems,
} from './math';
import { MAX_ITEMS } from './receiptSeed';
import {
  type RoomSnapshot,
  type TipFallback,
  itemIdSchema,
  receiptItemFieldsSchema,
  roomMetaSchema,
} from './roomSnapshot';
import { personIdFor } from './roomSnapshot.testing';

/** A currency as a receipt might name it, with the code it stands for and its decimals. */
type WrittenCurrency = {
  readonly written: string | undefined;
  readonly code: string;
  readonly exponent: number;
};

/** A code written in any mix of cases. */
function anyCase(code: string) {
  return fc
    .array(fc.boolean(), { minLength: code.length, maxLength: code.length })
    .map((upper) =>
      [...code].map((c, i) => (upper[i] === true ? c.toUpperCase() : c.toLowerCase())).join(''),
    );
}

function writtenAs(code: string, exponent: number) {
  return anyCase(code).map((written): WrittenCurrency => ({ written, code, exponent }));
}

/** Currencies with 0, 2 and 3 decimals in any case, and the missing or invalid ones that mean USD. */
const receiptCurrency = fc.oneof(
  writtenAs('JPY', 0),
  writtenAs('KRW', 0),
  writtenAs('USD', 2),
  writtenAs('EUR', 2),
  writtenAs('KWD', 3),
  writtenAs('BHD', 3),
  fc
    .constantFrom(undefined, '', 'US', 'dollars', '12€', ' EUR')
    .map((written): WrittenCurrency => ({ written, code: 'USD', exponent: 2 })),
);

/**
 * The display currency: the receipt's own in any case, another one, or none, written as nothing or
 * as text that isn't a currency, which the room reads as none.
 */
const displayCurrency = fc.oneof(
  fc.constantFrom('', 'US', 'dollars', '12€', ' EUR'),
  writtenAs('USD', 2),
  writtenAs('EUR', 2),
  writtenAs('JPY', 0),
  writtenAs('KWD', 3),
);

const ids = ['a', 'b', 'c', 'd'] as const;

/** The participant id of the participant, or the stranger, a claim names. */
function idOf(label: string) {
  return personIdFor(label);
}

/** Whom an item's claims name: each participant claiming, unclaiming or absent, plus a stranger. */
const claims = fc.record(
  { a: fc.boolean(), b: fc.boolean(), c: fc.boolean(), d: fc.boolean(), stranger: fc.boolean() },
  { requiredKeys: [] },
);

const minor = fc.integer({ min: 0, max: 1_000_000 });

/**
 * How far past its rounded value an item's amount is written, up to 0.45 of a minor unit, as a
 * receipt might, so every amount still rounds to its `minor`.
 */
const offset = fc.double({ min: 0, max: 0.45, noNaN: true });

const receipt = fc.record({
  currency: receiptCurrency,
  participantCount: fc.integer({ min: 0, max: ids.length }),
  items: fc.array(fc.record({ minor, claims, offset }), { maxLength: 6 }),
  // A tax or service charge as a receipt adds one: none, or an amount. A negative one reads as one
  // the room can't read, as `writtenAddOn` writes it.
  taxMinor: fc.oneof(fc.constant(0), minor),
  serviceChargeMinor: fc.oneof(fc.constant(0), minor),
  cardTipMinor: fc.oneof(fc.constant(0), minor),
  cashTipMinor: fc.oneof(fc.constant(0), minor),
  display: displayCurrency,
  bankUsd: fc.oneof(fc.constant(0), fc.double({ min: 0.01, max: 100_000, noNaN: true })),
  rate: fc.oneof(fc.constant(0), fc.double({ min: 0.0001, max: 10_000, noNaN: true })),
});

/**
 * A tip as a device might store it that doesn't decode: words, a comma for the decimal point, text
 * that isn't a finite number, a tip below 0, or one past the largest amount in any currency.
 */
const unreadableTip = fc.oneof(
  fc.constantFrom('three euros', '3,00', '€3', 'NaN', 'Infinity'),
  minor.map((amount) => -(amount + 1)),
  fc.double({ min: 1e14, max: Number.MAX_VALUE, noNaN: true }),
);

/**
 * How a device wrote a tip: as the receipt's amount; blank, as nothing, spaces or a missing value,
 * which reads as no tip; or as text that doesn't decode.
 */
const writtenTip = fc.oneof(
  fc.constant({ kind: 'amount' } as const),
  fc.constantFrom('', '   ', undefined).map((written) => ({ kind: 'blank', written }) as const),
  unreadableTip.map((written) => ({ kind: 'unreadable', written }) as const),
);

type WrittenTip = typeof writtenTip extends fc.Arbitrary<infer T> ? T : never;

/**
 * How a device wrote a tax or service charge: as the receipt's amount; blank, which reads as none;
 * or as text that doesn't decode, a number below 0, or one past the largest amount in any currency.
 * As with a tip, a negative one doesn't decode, as the owner decided on #357.
 */
const writtenAddOn = fc.oneof(
  fc.constant({ kind: 'amount' } as const),
  fc.constantFrom('', '   ', undefined).map((written) => ({ kind: 'blank', written }) as const),
  fc
    .oneof(
      fc.constantFrom('1.60 tax', '1,60', '€1.60', 'NaN', 'Infinity'),
      fc.double({ max: -Number.MIN_VALUE, noNaN: true, noDefaultInfinity: true }),
      fc.double({ min: 1e14, max: Number.MAX_VALUE, noNaN: true }),
    )
    .map((written) => ({ kind: 'unreadable', written }) as const),
);

type WrittenAddOn = typeof writtenAddOn extends fc.Arbitrary<infer T> ? T : never;

type GeneratedReceipt = DeepReadonly<typeof receipt extends fc.Arbitrary<infer R> ? R : never>;

/**
 * A receipt the properties check. Its tax and service charge are optional, so a receipt a property
 * shrank to before the room had them reads as having none.
 */
type Receipt = Omit<GeneratedReceipt, 'taxMinor' | 'serviceChargeMinor'> &
  Partial<Pick<GeneratedReceipt, 'taxMinor' | 'serviceChargeMinor'>>;

/** The receipt's tax, in minor units: 0 when it has none. */
function taxOf(r: Receipt) {
  return r.taxMinor ?? 0;
}

/** The receipt's service charge, in minor units: 0 when it has none. */
function serviceChargeOf(r: Receipt) {
  return r.serviceChargeMinor ?? 0;
}

function major(amountMinor: number, exponent: number) {
  return amountMinor / 10 ** exponent;
}

function snapshotOf(r: Receipt): RoomSnapshot {
  const participants = ids
    .slice(0, r.participantCount)
    .map((id, colorIdx) => ({ id: idOf(id), name: id.toUpperCase(), number: null, colorIdx }));
  const meta = roomMetaSchema.parse({
    title: 'Receipt',
    address: '',
    phone: '',
    website: '',
    purchasedAt: '',
    mealType: '',
    tax: major(taxOf(r), r.currency.exponent),
    serviceCharge: major(serviceChargeOf(r), r.currency.exponent),
    cardTipEur: major(r.cardTipMinor, r.currency.exponent),
    cashTipEur: major(r.cashTipMinor, r.currency.exponent),
    bankUsd: r.bankUsd,
    currency: r.currency.written,
    exchange: {
      base: r.currency.code,
      currency: typeof r.display === 'string' ? r.display : r.display.written,
      rate: r.rate,
      date: '',
    },
  });
  // Each price is read against the receipt's currency, as the room reads it, with one schema.
  const itemFields = receiptItemFieldsSchema(meta.currency);
  return {
    ...meta,
    copy: 'current',
    whoIsHere: { status: 'online', here: [] },
    participants,
    items: r.items.map((item, order) => ({
      id: itemIdSchema.parse(`item-${order}`),
      ...itemFields.parse({
        name: `Item ${order}`,
        en: '',
        eur: major(item.minor + item.offset, r.currency.exponent),
        order,
      }),
      claims: Object.fromEntries(
        Object.entries(item.claims).map(([label, claimed]) => [idOf(label), claimed]),
      ),
    })),
  };
}

/** The ids of the participants who claim an item. */
function claimantsOf(r: Receipt, item: Receipt['items'][number]) {
  return ids
    .slice(0, r.participantCount)
    .filter((id) => item.claims[id as keyof typeof item.claims] === true);
}

function sum(values: readonly number[]) {
  return values.reduce((total, value) => total + value, 0);
}

/** The amounts of the items priced above zero, added up: what the receipt charges before discounts. */
function chargesOf(items: Receipt['items']) {
  return sum(items.map((item) => Math.max(0, item.minor)));
}

/** A price as a receipt might list it: free, a charge, or a discount. */
const price = fc.oneof(
  fc.constant(0),
  minor,
  minor.map((amount) => -amount),
);

/** Either of the tip split's fallbacks. */
const tipFallback = fc.constantFrom<TipFallback>('evenAmongClaimers', 'unassigned');

/**
 * Whether a receipt's tax, service charge and tips are left unassigned under `fallback`: no
 * participant claims an item priced above zero, and either the fallback leaves them unassigned or
 * no participant claims anything.
 */
function tipUnassigned(r: Receipt, fallback: TipFallback) {
  const claimed = r.items.filter((item) => claimantsOf(r, item).length > 0);
  if (claimed.some((item) => item.minor > 0)) return false;
  return fallback === 'unassigned' || claimed.length === 0;
}

/** A run of `count` items of `minor` minor units each, claimed by `claimant`, or by no one. */
type ItemRun = readonly [count: number, minor: number, claimant: 'a' | 'b' | null];

/** A receipt the properties shrank to, its items written as runs. */
type ShrunkReceipt = Omit<Receipt, 'items'> & { readonly runs: readonly ItemRun[] };

/** The receipt a shrunk one stands for, each run spelled out as its items. */
function receiptOf({ runs, ...rest }: ShrunkReceipt): Receipt {
  return {
    ...rest,
    items: runs.flatMap(([count, amount, claimant]) =>
      Array.from({ length: count }, () => ({
        minor: amount,
        claims: claimant === null ? {} : claimant === 'a' ? { a: true } : { b: true },
        offset: 0,
      })),
    ),
  };
}

/**
 * Receipts the tip properties shrank to while tips were again split by each person's items net of
 * their discounts. In each, a participant claims a discount and no one claims a charge, so the
 * tips go evenly to the claimers. Net weights gave those claimers nothing, so the tips vanished.
 */
// Found by a local run on #303.
const shrunkGrossCharges: readonly ShrunkReceipt[] = [
  {
    currency: { written: 'jpy', code: 'JPY', exponent: 0 },
    participantCount: 1,
    runs: [
      [2, 0, null],
      [1, -1, 'a'],
    ],
    cardTipMinor: 0,
    cashTipMinor: 1,
    display: { written: 'eur', code: 'EUR', exponent: 2 },
    bankUsd: 0.01,
    rate: 0,
  },
  {
    currency: { written: 'krw', code: 'KRW', exponent: 0 },
    participantCount: 2,
    runs: [[1, -1, 'b']],
    cardTipMinor: 0,
    cashTipMinor: 1,
    display: { written: 'jpy', code: 'JPY', exponent: 0 },
    bankUsd: 0.01,
    rate: 0.0001,
  },
  {
    currency: { written: undefined, code: 'USD', exponent: 2 },
    participantCount: 1,
    runs: [
      [1, 0, null],
      [1, -1, 'a'],
    ],
    cardTipMinor: 1,
    cashTipMinor: 0,
    display: { written: 'eur', code: 'EUR', exponent: 2 },
    bankUsd: 0.01,
    rate: 0,
  },
  {
    currency: { written: 'krw', code: 'KRW', exponent: 0 },
    participantCount: 1,
    runs: [
      [1, 0, null],
      [1, -1, 'a'],
    ],
    cardTipMinor: 0,
    cashTipMinor: 1,
    display: { written: 'eur', code: 'EUR', exponent: 2 },
    bankUsd: 0.01,
    rate: 0.0001,
  },
  {
    currency: { written: 'usd', code: 'USD', exponent: 2 },
    participantCount: 1,
    runs: [
      [1, 0, null],
      [1, -1, 'a'],
    ],
    cardTipMinor: 0,
    cashTipMinor: 1,
    display: { written: 'usd', code: 'USD', exponent: 2 },
    bankUsd: 0,
    rate: 0,
  },
];

/**
 * Receipts within the amount limit the tip properties shrank to, as `shrunkGrossCharges` were. In
 * each, the one participant claims only discounts of the limit, so the whole tip goes to them.
 */
// Found by a local run on #303.
const shrunkTipsWithinLimit: readonly ShrunkReceipt[] = [
  {
    currency: { written: 'eur', code: 'EUR', exponent: 2 },
    participantCount: 1,
    runs: [
      [1, MAX_MINOR, null],
      [1, -MAX_MINOR, 'a'],
      [1, MAX_MINOR, null],
      [1, -MAX_MINOR, 'a'],
      [164, MAX_MINOR, null],
      [1, -MAX_MINOR, 'a'],
      [31, MAX_MINOR, null],
    ],
    cardTipMinor: MAX_MINOR,
    cashTipMinor: 0,
    display: { written: 'kwd', code: 'KWD', exponent: 3 },
    bankUsd: 0,
    rate: 0,
  },
  {
    currency: { written: 'kwd', code: 'KWD', exponent: 3 },
    participantCount: 1,
    runs: [
      [199, MAX_MINOR, null],
      [1, -MAX_MINOR, 'a'],
    ],
    cardTipMinor: MAX_MINOR,
    cashTipMinor: 0,
    display: '',
    bankUsd: 0,
    rate: 5e-324,
  },
  {
    currency: { written: 'eur', code: 'EUR', exponent: 2 },
    participantCount: 1,
    runs: [[1, -MAX_MINOR, 'a']],
    cardTipMinor: MAX_MINOR,
    cashTipMinor: 0,
    display: { written: 'kwd', code: 'KWD', exponent: 3 },
    bankUsd: 0,
    rate: 0,
  },
  {
    currency: { written: 'jpy', code: 'JPY', exponent: 0 },
    participantCount: 1,
    runs: [
      [75, MAX_MINOR, null],
      [1, -MAX_MINOR, 'a'],
      [2, MAX_MINOR, null],
      [1, -MAX_MINOR, 'a'],
      [2, MAX_MINOR, null],
      [1, -MAX_MINOR, 'a'],
      [118, MAX_MINOR, null],
    ],
    cardTipMinor: MAX_MINOR,
    cashTipMinor: 0,
    display: { written: 'jpy', code: 'JPY', exponent: 0 },
    bankUsd: 0,
    rate: 5e-324,
  },
];

/**
 * Receipts the grand total's balance shrank to while `unassignedTip` was left out of it, or out of
 * the grand total: no participants, no items, and a tip, which no one is charged.
 */
// Found by a local run on #303.
const shrunkBalance: readonly ShrunkReceipt[] = [
  {
    currency: { written: 'jpy', code: 'JPY', exponent: 0 },
    participantCount: 0,
    runs: [],
    cardTipMinor: 0,
    cashTipMinor: 1,
    display: '',
    bankUsd: 0,
    rate: 5e-324,
  },
  {
    currency: { written: 'cLf', code: 'CLF', exponent: 4 },
    participantCount: 0,
    runs: [],
    cardTipMinor: 0,
    cashTipMinor: MAX_MINOR,
    display: { written: 'usd', code: 'USD', exponent: 2 },
    bankUsd: 0,
    rate: 0,
  },
  {
    currency: { written: 'clf', code: 'CLF', exponent: 4 },
    participantCount: 0,
    runs: [],
    cardTipMinor: 0,
    cashTipMinor: MAX_MINOR,
    display: { written: 'usd', code: 'USD', exponent: 2 },
    bankUsd: 0,
    rate: 5e-324,
  },
  {
    currency: { written: 'KWd', code: 'KWD', exponent: 3 },
    participantCount: 0,
    runs: [],
    cardTipMinor: 0,
    cashTipMinor: MAX_MINOR,
    display: { written: 'usd', code: 'USD', exponent: 2 },
    bankUsd: 0,
    rate: 0,
  },
  {
    currency: { written: 'JpY', code: 'JPY', exponent: 0 },
    participantCount: 0,
    runs: [],
    cardTipMinor: MAX_MINOR,
    cashTipMinor: 0,
    display: '',
    bankUsd: 0,
    rate: 0,
  },
  {
    currency: { written: 'eUR', code: 'EUR', exponent: 2 },
    participantCount: 0,
    runs: [],
    cardTipMinor: MAX_MINOR,
    cashTipMinor: 0,
    display: { written: 'usd', code: 'USD', exponent: 2 },
    bankUsd: 0,
    rate: 5e-324,
  },
];

/** A receipt whose items may be free or discounts, so its total may be zero or below. */
const pricedReceipt = fc
  .tuple(receipt, fc.array(price, { minLength: 6, maxLength: 6 }))
  .map(([r, prices]): Receipt => ({
    ...r,
    items: r.items.map((item, index) => ({ ...item, minor: prices[index] ?? 0 })),
  }));

/**
 * The portion of a tip a person's share is within one unit of: none while it's unassigned, else
 * their part of the gross charges, else, with none, an even part among claimers.
 */
function tipPortion(
  unassigned: boolean,
  gross: number,
  totalGross: number,
  even: { readonly claims: boolean; readonly claimers: number },
) {
  if (unassigned) return 0;
  if (totalGross > 0) return gross / totalGross;
  return even.claims ? 1 / even.claimers : 0;
}

describe('allocateMinor', () => {
  const weights = fc.array(fc.oneof(fc.constant(0), fc.integer({ min: 1, max: 1_000_000 })), {
    maxLength: 8,
  });

  it('gives out exactly the total, each share within one unit of its exact proportion', () => {
    fc.assert(
      fc.property(minor, weights, (total, w) => {
        const shares = allocateMinor(total, w);
        const weightSum = sum(w);
        expect(shares).toHaveLength(w.length);
        if (weightSum === 0) {
          expect(shares.every((share) => share === 0)).toBe(true);
          return;
        }
        expect(sum(shares)).toBe(total);
        shares.forEach((share, i) => {
          expect(Number.isInteger(share)).toBe(true);
          expect(Math.abs(share - (total * (w[i] ?? NaN)) / weightSum)).toBeLessThan(1);
        });
      }),
    );
  });

  it('agrees with largest remainders worked out exactly, ties going to the lowest index', () => {
    fc.assert(
      fc.property(allocation, ({ total, weights: w }) => {
        expect(allocateMinor(total, w)).toStrictEqual(exactAllocation(total, w));
      }),
      {
        examples: [
          // Found by a local run on #284.
          [{ total: 21, weights: [20, 8, 8] }],
          // Found by a local run on #284.
          [{ total: 3899581450205444, weights: [1125693144423857, 14, 62889531738125, 5] }],
          // Found by a local run on #284.
          [{ total: 5308366602582296, weights: [890204855231438, 356163120226675] }],
          // Found by a local run on #284.
          [{ total: 9007199254740862, weights: [1, 6] }],
          // Found by a local run on #284.
          [{ total: 8654541200385956, weights: [7] }],
          // Found by a local run on #284.
          [{ total: 8650609560838499, weights: [431726766198746, 933984378475719] }],
          // Found by a local run on #284.
          [{ total: 3089007436722132, weights: [16, 6] }],
          // Found by a review of #357. A negative weight takes its turn for a leftover unit, as a
          // weight above 0 does; only a part that weighs nothing is left out of the turn.
          [{ total: 1, weights: [-1, 2, 2] }],
        ],
      },
    );
  });
});

/** `a` divided by `b`, which is above 0, rounded down rather than towards 0. */
function floorDiv(a: bigint, b: bigint) {
  return a >= BigInt(0) ? a / b : -((-a + b - BigInt(1)) / b);
}

/**
 * allocateMinor's split worked out in exact integers another way: each part takes the floor of its
 * exact share, and a part takes a leftover unit when fewer parts than there are leftover units come
 * before it. A part comes before it with a larger remainder, or an equal one and a lower index.
 */
function exactAllocation(total: number, weights: readonly number[]): readonly number[] {
  const weightSum = weights.reduce((s, w) => s + BigInt(w), BigInt(0));
  if (weightSum <= BigInt(0)) return weights.map(() => 0);
  const parts = weights.map((w) => {
    const product = BigInt(total) * BigInt(w);
    const floor = floorDiv(product, weightSum);
    return { floor, remainder: product - floor * weightSum };
  });
  const leftover = BigInt(total) - parts.reduce((s, { floor }) => s + floor, BigInt(0));
  return parts.map(({ floor, remainder }, i) => {
    const before = parts.filter(
      (other, j) => other.remainder > remainder || (other.remainder === remainder && j < i),
    ).length;
    return Number(BigInt(before) < leftover ? floor + BigInt(1) : floor);
  });
}

/** `value` inserted into `list` at `position`, wrapped to the list's length. */
function insertAt(list: readonly number[], position: number, value: number) {
  const at = position % (list.length + 1);
  return [...list.slice(0, at), value, ...list.slice(at)];
}

function gcd(a: number, b: number): number {
  return b === 0 ? a : gcd(b, a % b);
}

/** Small totals and weights, either of which may be negative, as a discount line can make them. */
const smallAllocation = fc.record({
  total: fc.integer({ min: -20, max: 20 }),
  weights: fc.array(fc.integer({ min: -12, max: 12 }), { maxLength: 6 }),
});

/**
 * Weights holding two, `x` and `x + m`, whose exact remainders are equal, at any two places. The
 * total is a multiple of `S / gcd(S, m)`, where `S` is the weights' sum, so `total · m` is a
 * multiple of `S`. Scaling every weight by `scale` keeps the tie, and a large scale with a large
 * total takes `total · weight` past `Number.MAX_SAFE_INTEGER`.
 */
const tiedAllocation = fc
  .record({
    x: fc.integer({ min: 0, max: 12 }),
    m: fc.integer({ min: 1, max: 12 }),
    others: fc.array(fc.integer({ min: 0, max: 12 }), { maxLength: 4 }),
    multiple: fc.oneof(fc.integer({ min: 1, max: 20 }), fc.maxSafeNat()),
    first: fc.nat(),
    second: fc.nat(),
    scale: fc.oneof(fc.constant(1), fc.integer({ min: 1, max: 1_000_000_000 })),
  })
  .map(({ x, m, others, multiple, first, second, scale }) => {
    const weightSum = 2 * x + m + sum(others);
    const step = weightSum / gcd(weightSum, m);
    const total = ((multiple % Math.floor(Number.MAX_SAFE_INTEGER / step)) + 1) * step;
    const weights = insertAt(insertAt(others, first, x), second, x + m);
    return { total, weights: weights.map((w) => w * scale) };
  });

/** Totals and weights so large that `total · weight` passes `Number.MAX_SAFE_INTEGER`. */
const largeAllocation = fc.record({
  total: fc.maxSafeNat(),
  weights: fc.array(
    fc.bigInt({ min: BigInt(0), max: BigInt(Math.floor(Number.MAX_SAFE_INTEGER / 8)) }).map(Number),
    { maxLength: 8 },
  ),
});

const allocation = fc.oneof(smallAllocation, tiedAllocation, largeAllocation);

describe('computeReceiptMath', () => {
  it('reads the receipt currency in any case, and falls back to USD', () => {
    fc.assert(
      fc.property(receipt, (r) => {
        const result = computeReceiptMath(snapshotOf(r));
        expect(result.currency).toBe(r.currency.code);
        expect(result.exponent).toBe(r.currency.exponent);
      }),
    );
  });

  it('gives each claimant an equal share of an item, to within one minor unit', () => {
    fc.assert(
      fc.property(receipt, (r) => {
        const result = computeReceiptMath(snapshotOf(r));
        ids.slice(0, r.participantCount).forEach((id) => {
          const claimed = r.items
            .map((item) => ({ item, claimants: claimantsOf(r, item) }))
            .filter(({ claimants }) => claimants.includes(id));
          const fewest = sum(
            claimed.map(({ item, claimants }) => Math.floor(item.minor / claimants.length)),
          );
          const most = sum(
            claimed.map(({ item, claimants }) => Math.ceil(item.minor / claimants.length)),
          );
          const subtotal = result.perPerson[idOf(id)]?.itemsSubtotalMinor;
          expect(subtotal).toBeGreaterThanOrEqual(fewest);
          expect(subtotal).toBeLessThanOrEqual(most);
        });
      }),
    );
  });

  it('gives everyone the same subtotal when they share identical items, one per claimant', () => {
    // The leftover minor units of each item go to a different claimant in turn, so n identical
    // items split n ways leave no one ahead.
    fc.assert(
      fc.property(fc.integer({ min: 1, max: ids.length }), minor, (count, amount) => {
        const everyone = Object.fromEntries(ids.slice(0, count).map((id) => [id, true]));
        const r: Receipt = {
          currency: { written: 'USD', code: 'USD', exponent: 2 },
          participantCount: count,
          items: Array.from({ length: count }, () => ({
            minor: amount,
            claims: everyone,
            offset: 0,
          })),
          cardTipMinor: 0,
          cashTipMinor: 0,
          display: '',
          bankUsd: 0,
          rate: 0,
        };
        const subtotals = Object.values(computeReceiptMath(snapshotOf(r)).perPerson).map(
          (p) => p.itemsSubtotalMinor,
        );
        expect(new Set(subtotals).size).toBe(1);
        expect(sum(subtotals)).toBe(amount * count);
      }),
    );
  });

  it('shares add up exactly to the claimed items, the tax, the service charge and both tips', () => {
    fc.assert(
      fc.property(receipt, (r) => {
        const result = computeReceiptMath(snapshotOf(r));
        const people = Object.values(result.perPerson);
        const claimedMinor = sum(
          r.items.filter((item) => claimantsOf(r, item).length > 0).map((item) => item.minor),
        );
        // No item is a discount, so the tips are split whenever any participant claims an item.
        const anyoneClaims = r.items.some((item) => claimantsOf(r, item).length > 0);
        expect(sum(people.map((p) => p.itemsSubtotalMinor))).toBe(claimedMinor);
        expect(sum(people.map((p) => p.cardTipShareMinor))).toBe(anyoneClaims ? r.cardTipMinor : 0);
        expect(sum(people.map((p) => p.cashTipShareMinor))).toBe(anyoneClaims ? r.cashTipMinor : 0);
        expect(sum(people.map((p) => p.taxShareMinor))).toBe(anyoneClaims ? taxOf(r) : 0);
        expect(sum(people.map((p) => p.serviceChargeShareMinor))).toBe(
          anyoneClaims ? serviceChargeOf(r) : 0,
        );
        people.forEach((p) => {
          expect(p.totalMinor).toBe(
            p.itemsSubtotalMinor +
              p.taxShareMinor +
              p.serviceChargeShareMinor +
              p.cardTipShareMinor +
              p.cashTipShareMinor,
          );
        });
        expect(Object.keys(result.perPerson)).toEqual(ids.slice(0, r.participantCount).map(idOf));
      }),
    );
  });

  it("counts a blank tip or one it can't read as 0, and names only one it can't read, card first", () => {
    fc.assert(
      fc.property(receipt, writtenTip, writtenTip, (r, card, cash) => {
        /** The tip's minor units in the same receipt with only amounts written: 0 unless it's one. */
        function minorOf(tip: WrittenTip, amountMinor: number) {
          return tip.kind === 'amount' ? amountMinor : 0;
        }
        /** The tip as the device stored it. */
        function storedAs(tip: WrittenTip, amountMinor: number) {
          return tip.kind === 'amount' ? major(amountMinor, r.currency.exponent) : tip.written;
        }
        const amountsOnly = snapshotOf({
          ...r,
          cardTipMinor: minorOf(card, r.cardTipMinor),
          cashTipMinor: minorOf(cash, r.cashTipMinor),
        });
        const tips = roomMetaSchema.parse({
          currency: r.currency.written,
          cardTipEur: storedAs(card, r.cardTipMinor),
          cashTipEur: storedAs(cash, r.cashTipMinor),
        });
        const result = computeReceiptMath({
          ...amountsOnly,
          cardTipEur: tips.cardTipEur,
          cashTipEur: tips.cashTipEur,
        });
        expect(result).toStrictEqual({
          ...computeReceiptMath(amountsOnly),
          unreadableTips: [
            ...(card.kind === 'unreadable' ? ['card'] : []),
            ...(cash.kind === 'unreadable' ? ['cash'] : []),
          ],
        });
      }),
    );
  });

  it("counts a blank tax or service charge, or one it can't read, a negative one included, as 0", () => {
    fc.assert(
      fc.property(receipt, writtenAddOn, writtenAddOn, (r, tax, serviceCharge) => {
        /** The amount as the device stored it, else written as `amountMinor` minor units. */
        function storedAs(written: WrittenAddOn, amountMinor: number) {
          return written.kind === 'amount'
            ? major(amountMinor, r.currency.exponent)
            : written.written;
        }
        const amountsOnly = snapshotOf({
          ...r,
          taxMinor: tax.kind === 'amount' ? taxOf(r) : 0,
          serviceChargeMinor: serviceCharge.kind === 'amount' ? serviceChargeOf(r) : 0,
        });
        const stored = roomMetaSchema.parse({
          currency: r.currency.written,
          tax: storedAs(tax, taxOf(r)),
          serviceCharge: storedAs(serviceCharge, serviceChargeOf(r)),
        });
        expect(
          computeReceiptMath({
            ...amountsOnly,
            tax: stored.tax,
            serviceCharge: stored.serviceCharge,
          }),
        ).toStrictEqual(computeReceiptMath(amountsOnly));
      }),
    );
  });

  it("counts as unclaimed the charges no participant claims, a stranger's claim and discounts aside", () => {
    fc.assert(
      fc.property(pricedReceipt, (r) => {
        const snapshot = snapshotOf(r);
        const result = computeReceiptMath(snapshot);
        const unclaimed = r.items.filter((item) => claimantsOf(r, item).length === 0);
        expect(snapshot.items.map((item) => isClaimed(item, snapshot.participants))).toEqual(
          r.items.map((item) => claimantsOf(r, item).length > 0),
        );
        expect(
          claimProgress(snapshot.items, snapshot.participants, snapshot.currency)?.unclaimed ?? 0,
        ).toBe(major(chargesOf(unclaimed), r.currency.exponent));
        expect(result.itemsSubtotal).toBe(
          major(sum(r.items.map((item) => item.minor)), r.currency.exponent),
        );
      }),
    );
  });

  it("splits the tax, the service charge and each tip by each person's gross charges, else as the fallback says", () => {
    fc.assert(
      fc.property(pricedReceipt, tipFallback, (r, fallback) => {
        const snapshot = snapshotOf(r);
        const result = computeReceiptMath(snapshot, fallback);
        const people = Object.values(result.perPerson);
        // Each person's gross charges: their shares of the items priced above zero.
        const charges = shareItems(snapshot.items, snapshot.participants, snapshot.currency)
          .filter((_, index) => (r.items[index]?.minor ?? 0) > 0)
          .flatMap(({ shares }) => shares);
        function grossOf(id: string) {
          return sum(
            charges.filter((share) => share.participant.id === id).map(({ minor }) => minor),
          );
        }
        const claimers = new Set<string>(
          r.items.flatMap((item) => claimantsOf(r, item)).map((label) => idOf(label)),
        );
        const totalGross = sum(people.map((p) => grossOf(p.participant.id)));
        const unassigned = tipUnassigned(r, fallback);
        expect(result.unassignedTip).toBe(
          unassigned ? major(r.cardTipMinor + r.cashTipMinor, r.currency.exponent) : 0,
        );
        expect(result.unassignedTax).toBe(unassigned ? major(taxOf(r), r.currency.exponent) : 0);
        expect(result.unassignedServiceCharge).toBe(
          unassigned ? major(serviceChargeOf(r), r.currency.exponent) : 0,
        );
        people.forEach((p) => {
          const portion = tipPortion(unassigned, grossOf(p.participant.id), totalGross, {
            claims: claimers.has(p.participant.id),
            claimers: claimers.size,
          });
          expect(Math.abs(p.taxShareMinor - taxOf(r) * portion)).toBeLessThan(1);
          expect(Math.abs(p.serviceChargeShareMinor - serviceChargeOf(r) * portion)).toBeLessThan(
            1,
          );
          expect(Math.abs(p.cardTipShareMinor - r.cardTipMinor * portion)).toBeLessThan(1);
          expect(Math.abs(p.cashTipShareMinor - r.cashTipMinor * portion)).toBeLessThan(1);
        });
      }),
      {
        // Found by a local run on #303.
        examples: shrunkGrossCharges.map((shrunk): readonly [Receipt, TipFallback] => [
          receiptOf(shrunk),
          'evenAmongClaimers',
        ]),
      },
    );
  });

  it('converts every share at the bank charge, else the stored rate, else not at all', () => {
    fc.assert(
      fc.property(receipt, (r) => {
        const result = computeReceiptMath(snapshotOf(r));
        const people = Object.values(result.perPerson);
        // A display currency that isn't one, or is the receipt's own, is none.
        const chosen =
          typeof r.display === 'string' || r.display.code === r.currency.code ? null : r.display;
        const display = chosen?.code ?? (r.bankUsd > 0 ? 'USD' : null);
        const displayExponent = chosen?.exponent ?? 2;
        const cardTotalMinor =
          sum(r.items.map((item) => item.minor)) + taxOf(r) + serviceChargeOf(r) + r.cardTipMinor;
        const bankApplies = r.bankUsd > 0 && cardTotalMinor > 0;
        const converts =
          display !== null && display !== r.currency.code && (bankApplies || r.rate > 0);

        if (!converts) {
          expect(result.displayCurrency).toBeNull();
          expect(result.effectiveRate).toBeNull();
          expect(people.every((p) => p.converted === null)).toBe(true);
          return;
        }
        const rate = bankApplies ? r.bankUsd / major(cardTotalMinor, r.currency.exponent) : r.rate;
        expect(result.displayCurrency).toBe(display);
        expect(result.isEstimatedRate).toBe(!bankApplies);
        expect(result.effectiveRate).toBeCloseTo(rate, 9);
        people.forEach((p) => {
          // The converted grand total is rounded to the display currency's minor unit, then
          // split, so a share is within one and a half of those units of its exact conversion.
          const convertedMinor = (p.converted as number) * 10 ** displayExponent;
          const exact = major(p.totalMinor, r.currency.exponent) * rate * 10 ** displayExponent;
          expect(Math.abs(convertedMinor - exact)).toBeLessThanOrEqual(1.5 + 1e-6 * exact);
        });
        // The converted shares add up exactly to the converted total, rounded once.
        const grandMinor = sum(people.map((p) => p.totalMinor));
        const convertedTotalMinor = toMinor(
          major(grandMinor, r.currency.exponent) * (result.effectiveRate as number),
          currencyCodeSchema.decode(display),
        );
        const convertedShares = people.map((p) =>
          Math.round((p.converted as number) * 10 ** displayExponent),
        );
        expect(sum(convertedShares)).toBe(convertedTotalMinor);
      }),
    );
  });
});

/** Currencies with 0, 2, 3 and 4 decimals, 4 being the most any currency has. */
const anyDecimals = fc.oneof(
  writtenAs('JPY', 0),
  writtenAs('EUR', 2),
  writtenAs('KWD', 3),
  writtenAs('CLF', 4),
);

/**
 * Any whole number of minor units an amount within its currency's limit holds, `MAX_MINOR` either
 * way, the limit itself and 0 often.
 */
const minorWithinLimit = fc.oneof(
  fc.constantFrom(MAX_MINOR, -MAX_MINOR, 0),
  fc.integer({ min: -MAX_MINOR, max: MAX_MINOR }),
);

/**
 * Any whole number of minor units a tip within its currency's limit holds, from 0 to `MAX_MINOR`,
 * the limit itself and 0 often.
 */
const tipMinorWithinLimit = fc.oneof(
  fc.constantFrom(MAX_MINOR, 0),
  fc.integer({ min: 0, max: MAX_MINOR }),
);

/** KWD's limit, the least of the display currencies `displayCurrency` gives a bank charge in. */
const bankLimit = maxAmount(currencyCodeSchema.decode('KWD'));

/**
 * Any receipt the schema accepts: up to `MAX_ITEMS` items, any of them claimed, each amount within
 * its currency's limit, `MAX_MINOR` minor units, free items and discounts included, a tax, a
 * service charge and tips of 0 or more, and any conversion. Every amount is whole minor units, as
 * the split counts it.
 */
const receiptWithinLimit = anyDecimals.chain((currency) =>
  fc.record({
    currency: fc.constant(currency),
    participantCount: fc.integer({ min: 0, max: ids.length }),
    items: fc.oneof(
      fc.array(fc.record({ minor: minorWithinLimit, claims, offset: fc.constant(0) }), {
        maxLength: MAX_ITEMS,
      }),
      // As many items as a seed holds, each the limit or minus it, so a share can reach the most.
      fc.array(
        fc.record({
          minor: fc.constantFrom(MAX_MINOR, -MAX_MINOR),
          claims,
          offset: fc.constant(0),
        }),
        { minLength: MAX_ITEMS, maxLength: MAX_ITEMS },
      ),
    ),
    taxMinor: tipMinorWithinLimit,
    serviceChargeMinor: tipMinorWithinLimit,
    cardTipMinor: tipMinorWithinLimit,
    cashTipMinor: tipMinorWithinLimit,
    display: displayCurrency,
    bankUsd: fc.oneof(fc.constant(0), fc.double({ min: -bankLimit, max: bankLimit, noNaN: true })),
    rate: fc.oneof(
      fc.constant(0),
      fc.double({ min: Number.MIN_VALUE, max: MAX_RATE, noNaN: true }),
    ),
  }),
);

/** `values` added up exactly, past `Number.MAX_SAFE_INTEGER` if need be. */
function exactSum(values: readonly number[]) {
  return values.reduce((total, value) => total + BigInt(value), BigInt(0));
}

/**
 * A receipt where each participant claims an item of one price alone, claims nothing, or claims
 * only a free item, with a tax, a service charge and tips of any amounts of 0 or more. Everyone who
 * claims the priced item weighs the same in their split; with no one claiming one, everyone who
 * claims a free item does, as `evenAmongClaimers`, the room's fallback, splits them.
 */
const equalClaims = fc
  .record({
    currency: receiptCurrency,
    roles: fc.array(fc.constantFrom('pays', 'claimsNothing', 'claimsFree'), {
      minLength: 1,
      maxLength: ids.length,
    }),
    price: fc.integer({ min: 1, max: 1_000_000 }),
    taxMinor: minor,
    serviceChargeMinor: minor,
    cardTipMinor: minor,
    cashTipMinor: minor,
  })
  .map(({ price, roles, ...r }) => ({
    roles,
    receipt: {
      ...r,
      participantCount: roles.length,
      items: roles.flatMap((role, index) => {
        const id = ids[index] ?? 'a';
        if (role === 'claimsNothing') return [];
        return [{ minor: role === 'pays' ? price : 0, claims: { [id]: true }, offset: 0 }];
      }),
      display: '',
      bankUsd: 0,
      rate: 0,
    } satisfies Receipt,
  }));

describe('computeReceiptMath with equal claims', () => {
  it('gives no one sharing them more than one minor unit more than another across the tax, service charge and tips', () => {
    fc.assert(
      fc.property(equalClaims, ({ roles, receipt: r }) => {
        const sharing = roles.includes('pays') ? 'pays' : 'claimsFree';
        const people = Object.values(computeReceiptMath(snapshotOf(r)).perPerson);
        const parts = people.map(
          (p) =>
            p.taxShareMinor + p.serviceChargeShareMinor + p.cardTipShareMinor + p.cashTipShareMinor,
        );
        const shared = parts.filter((_, index) => roles[index] === sharing);
        const others = parts.filter((_, index) => roles[index] !== sharing);
        expect(others.every((part) => part === 0)).toBe(true);
        if (shared.length === 0) return;
        expect(Math.max(...shared) - Math.min(...shared)).toBeLessThanOrEqual(1);
        expect(sum(shared)).toBe(taxOf(r) + serviceChargeOf(r) + r.cardTipMinor + r.cashTipMinor);
      }),
      {
        examples: [
          // Found by a review of #357. A and C each claim an item and B claims nothing: leftover
          // units that turned over everyone skipped B, so C paid 4 units and A 2.
          [
            {
              roles: ['pays', 'claimsNothing', 'pays'],
              receipt: {
                currency: { written: 'EUR', code: 'EUR', exponent: 2 },
                participantCount: 3,
                items: [
                  { minor: 1000, claims: { a: true }, offset: 0 },
                  { minor: 1000, claims: { c: true }, offset: 0 },
                ],
                taxMinor: 4,
                serviceChargeMinor: 1,
                cardTipMinor: 1,
                cashTipMinor: 0,
                display: '',
                bankUsd: 0,
                rate: 0,
              },
            },
          ],
        ],
      },
    );
  });
});

describe('computeReceiptMath within the amount limit', () => {
  it("splits any receipt's items into shares that are safe integers adding up exactly", () => {
    fc.assert(
      fc.property(receiptWithinLimit, (r) => {
        const snapshot = snapshotOf(r);
        const result = computeReceiptMath(snapshot);
        shareItems(snapshot.items, snapshot.participants, snapshot.currency).forEach(
          ({ shares }, index) => {
            const minors = shares.map(({ minor }) => minor);
            expect(minors.every(Number.isSafeInteger)).toBe(true);
            if (minors.length > 0) {
              expect(exactSum(minors)).toBe(BigInt(r.items[index]?.minor ?? NaN));
            }
          },
        );
        const subtotals = Object.values(result.perPerson).map((p) => p.itemsSubtotalMinor);
        expect(subtotals.every(Number.isSafeInteger)).toBe(true);
        const claimed = r.items.filter((item) => claimantsOf(r, item).length > 0);
        expect(exactSum(subtotals)).toBe(exactSum(claimed.map((item) => item.minor)));
        // No amount reaches allocate's guard, which gives NaN for one that isn't finite. Converted
        // shares are only checked to be finite: near the limit at an extreme rate, the converted
        // total passes the safe integers and its last digits round, as computeReceiptMath says.
        Object.values(result.perPerson).forEach((p) => {
          expect(p.converted === null || Number.isFinite(p.converted)).toBe(true);
        });
      }),
    );
  });

  it('splits the tax, service charge and tips into safe integers between 0 and each, adding up to each, or to 0 when unassigned', () => {
    fc.assert(
      fc.property(receiptWithinLimit, tipFallback, (r, fallback) => {
        const result = computeReceiptMath(snapshotOf(r), fallback);
        const people = Object.values(result.perPerson);
        const claimedMinor = exactSum(
          r.items.filter((item) => claimantsOf(r, item).length > 0).map((item) => item.minor),
        );
        const unassigned = tipUnassigned(r, fallback);
        // Each amount split on top of the items, with each person's part of it.
        const splits = [
          { amount: taxOf(r), part: (p: PersonTotal) => p.taxShareMinor },
          { amount: serviceChargeOf(r), part: (p: PersonTotal) => p.serviceChargeShareMinor },
          { amount: r.cardTipMinor, part: (p: PersonTotal) => p.cardTipShareMinor },
          { amount: r.cashTipMinor, part: (p: PersonTotal) => p.cashTipShareMinor },
        ];
        people.forEach((p) => {
          expect(
            [p.itemsSubtotalMinor, ...splits.map(({ part }) => part(p)), p.totalMinor].every(
              Number.isSafeInteger,
            ),
          ).toBe(true);
          splits.forEach(({ amount, part }) => {
            expect(part(p)).toBeGreaterThanOrEqual(0);
            expect(part(p)).toBeLessThanOrEqual(amount);
          });
        });
        splits.forEach(({ amount, part }) => {
          expect(exactSum(people.map(part))).toBe(BigInt(unassigned ? 0 : amount));
        });
        const addedMinor = exactSum(splits.map(({ amount }) => amount));
        expect(exactSum(people.map((p) => p.totalMinor))).toBe(
          claimedMinor + (unassigned ? BigInt(0) : addedMinor),
        );
        expect(result.unassignedTip).toBe(
          unassigned ? major(r.cardTipMinor + r.cashTipMinor, r.currency.exponent) : 0,
        );
        expect(result.unassignedTax).toBe(unassigned ? major(taxOf(r), r.currency.exponent) : 0);
        expect(result.unassignedServiceCharge).toBe(
          unassigned ? major(serviceChargeOf(r), r.currency.exponent) : 0,
        );
        // The bill balances: what each person pays, the tax, service charge and tips no one is
        // charged, and the items no one claims, discounts included, add up to the grand total,
        // which is every item, the tax, the service charge and the tips.
        const scale = 10 ** r.currency.exponent;
        const unclaimedMinor = exactSum(
          r.items.filter((item) => claimantsOf(r, item).length === 0).map((item) => item.minor),
        );
        const unassignedMinor = [
          result.unassignedTip,
          result.unassignedTax,
          result.unassignedServiceCharge,
        ].reduce((total, amount) => total + BigInt(Math.round(amount * scale)), BigInt(0));
        const balance =
          exactSum(people.map((p) => p.totalMinor)) + unassignedMinor + unclaimedMinor;
        const bill = exactSum(r.items.map((item) => item.minor)) + addedMinor;
        expect(balance).toBe(bill);
        expect(result.grandTotal).toBe(Number(bill) / scale);
      }),
      {
        // Found by a local run on #303.
        examples: [...shrunkTipsWithinLimit, ...shrunkBalance].map(
          (shrunk): readonly [Receipt, TipFallback] => [receiptOf(shrunk), 'evenAmongClaimers'],
        ),
      },
    );
  });
});

describe('shareItems', () => {
  it("shares each item exactly among its claimants, in the participants' order", () => {
    fc.assert(
      fc.property(receipt, (r) => {
        const snapshot = snapshotOf(r);
        const shared = shareItems(snapshot.items, snapshot.participants, snapshot.currency);
        expect(shared.map(({ item }) => item)).toStrictEqual(snapshot.items);
        shared.forEach(({ shares }, index) => {
          const item = r.items[index];
          expect(item).toBeDefined();
          if (item === undefined) return;
          const claimants = claimantsOf(r, item);
          expect(shares.map(({ participant }) => participant.id)).toEqual(claimants.map(idOf));
          if (claimants.length === 0) return;
          expect(sum(shares.map(({ minor }) => minor))).toBe(item.minor);
          shares.forEach(({ minor }) => {
            expect(Math.abs(minor - item.minor / claimants.length)).toBeLessThan(1);
          });
        });
      }),
    );
  });
});

describe('claimedPercent', () => {
  /** Claims that name no participant: each absent or off, and perhaps a stranger's, which doesn't count. */
  const noClaims = fc.record(
    {
      a: fc.constant(false),
      b: fc.constant(false),
      c: fc.constant(false),
      d: fc.constant(false),
      stranger: fc.boolean(),
    },
    { requiredKeys: [] },
  );

  /** `r` with `item` put in among its items, at `at` counted round them. */
  function withItem(r: Receipt, item: Receipt['items'][number], at: number): Receipt {
    const index = at % (r.items.length + 1);
    return { ...r, items: [...r.items.slice(0, index), item, ...r.items.slice(index)] };
  }

  /**
   * A priced receipt with an item priced above zero, claimed or not, and an item no participant
   * claims, plus up to 20 items of any amount within the limit, so 100 times the claimed charges can
   * pass `Number.MAX_SAFE_INTEGER`.
   */
  const chargedAndUnclaimed = fc
    .tuple(
      pricedReceipt,
      fc.array(fc.record({ minor: minorWithinLimit, claims, offset: fc.constant(0) }), {
        maxLength: 20,
      }),
      fc.record({ minor: fc.integer({ min: 1, max: MAX_MINOR }), claims, offset: fc.constant(0) }),
      fc.record({
        minor: fc.oneof(price, minorWithinLimit),
        claims: noClaims,
        offset: fc.constant(0),
      }),
      fc.nat(),
      fc.nat(),
    )
    .map(([r, large, charge, unclaimed, chargeAt, unclaimedAt]) =>
      withItem(
        withItem({ ...r, items: [...r.items, ...large] }, charge, chargeAt),
        unclaimed,
        unclaimedAt,
      ),
    );

  /** `total` minor units as items of `MAX_MINOR` each and one of what's left, each with `itemClaims`. */
  function itemsOf(total: number, itemClaims: Receipt['items'][number]['claims']) {
    const whole = Math.floor(total / MAX_MINOR);
    return [...Array.from({ length: whole }, () => MAX_MINOR), total - whole * MAX_MINOR]
      .filter((amount) => amount > 0)
      .map((amount) => ({ minor: amount, claims: itemClaims, offset: 0 }));
  }

  /** A hundredth of the charges of `MAX_ITEMS` items at the limit. */
  const largestUnit = (MAX_ITEMS * MAX_MINOR) / 100;

  /**
   * A receipt whose claimed charges are exactly `percent` of its charges, up to `MAX_ITEMS` times
   * `MAX_MINOR` in all, with an item unclaimed. Discounts, claimed or not, count toward neither.
   */
  const exactPercent = fc
    .record({
      r: receipt,
      currency: anyDecimals,
      percent: fc.integer({ min: 0, max: 99 }),
      unit: fc.oneof(
        fc.integer({ min: 1, max: 1000 }),
        fc.integer({ min: 1, max: largestUnit }),
        // Charges of a seed's worth of items or so near the limit, where 100 times the claimed
        // charges is past the safe integers and so most likely to round in floating point.
        { arbitrary: fc.integer({ min: largestUnit / 10, max: largestUnit }), weight: 4 },
      ),
      discounts: fc.array(
        fc.record({
          minor: fc.integer({ min: -MAX_MINOR, max: -1 }),
          claims,
          offset: fc.constant(0),
        }),
        { maxLength: 2 },
      ),
    })
    .map(({ r, currency, percent, unit, discounts }): Receipt => ({
      ...r,
      currency,
      participantCount: Math.max(1, r.participantCount),
      items: [
        ...itemsOf(percent * unit, { a: true }),
        ...itemsOf((100 - percent) * unit, {}),
        ...discounts,
      ],
    }));

  /** A receipt of at least one item, each free or a discount, so none is priced above zero. */
  const noCharges = fc
    .tuple(
      receipt,
      fc.array(
        fc.oneof(
          fc.constant(0),
          minor.map((amount) => -amount),
        ),
        {
          minLength: 7,
          maxLength: 7,
        },
      ),
      fc.record({ claims, offset }),
      fc.nat(),
    )
    .map(([r, prices, extra, extraAt]) =>
      withItem(
        { ...r, items: r.items.map((item, index) => ({ ...item, minor: prices[index] ?? 0 })) },
        { ...extra, minor: prices[6] ?? 0 },
        extraAt,
      ),
    );

  /** How many of a receipt's items a participant claims. */
  function claimedCountOf(r: Receipt) {
    return r.items.filter((item) => claimantsOf(r, item).length > 0).length;
  }

  /**
   * The receipts the claimed-share property shrank to while `floorPercent` counted 100 times the
   * claimed charges in floating point: each its currency, decimals, percent claimed, and a
   * hundredth of its charges.
   */
  // Found by a local run on #294.
  const shrunkExactPercents = [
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
  ] as const;

  /**
   * The receipts the claimed-share property shrank to while `claimedPercent` wasn't capped at 99:
   * one unit claimed, and a free item or a discount unclaimed, so it came out 100.
   */
  // Found by a local run on #294.
  const shrunkPastTheCap: readonly Receipt[] = [
    {
      currency: { written: 'bhd', code: 'BHD', exponent: 3 },
      participantCount: 1,
      items: [
        { minor: 0, claims: {}, offset: 0 },
        { minor: 1, claims: { a: true }, offset: 0 },
      ],
      cardTipMinor: 0,
      cashTipMinor: 0,
      display: { written: 'jpy', code: 'JPY', exponent: 0 },
      bankUsd: 0,
      rate: 0.0001,
    },
    {
      currency: { written: 'jpy', code: 'JPY', exponent: 0 },
      participantCount: 1,
      items: [
        { minor: -0, claims: {}, offset: 0 },
        { minor: 1, claims: { a: true }, offset: 0 },
      ],
      cardTipMinor: 0,
      cashTipMinor: 0,
      display: { written: 'kwd', code: 'KWD', exponent: 3 },
      bankUsd: 0.01,
      rate: 0,
    },
    {
      currency: { written: undefined, code: 'USD', exponent: 2 },
      participantCount: 2,
      items: [
        { minor: 0, claims: {}, offset: 0 },
        { minor: 1, claims: { b: true }, offset: 0 },
      ],
      cardTipMinor: 0,
      cashTipMinor: 0,
      display: '',
      bankUsd: 0.01,
      rate: 0,
    },
    {
      currency: { written: 'usd', code: 'USD', exponent: 2 },
      participantCount: 2,
      items: [
        { minor: -0, claims: {}, offset: 0 },
        { minor: 1, claims: { b: true }, offset: 0 },
      ],
      cardTipMinor: 0,
      cashTipMinor: 0,
      display: { written: 'eur', code: 'EUR', exponent: 2 },
      bankUsd: 0,
      rate: 0.0001,
    },
    {
      currency: { written: 'kwd', code: 'KWD', exponent: 3 },
      participantCount: 1,
      items: [
        { minor: 0, claims: {}, offset: 0 },
        { minor: 1, claims: { a: true }, offset: 0 },
      ],
      cardTipMinor: 0,
      cashTipMinor: 0,
      display: { written: 'usd', code: 'USD', exponent: 2 },
      bankUsd: 0.01,
      rate: 0,
    },
    {
      currency: { written: undefined, code: 'USD', exponent: 2 },
      participantCount: 1,
      items: [
        { minor: 0, claims: {}, offset: 0 },
        { minor: 1, claims: { a: true }, offset: 0 },
      ],
      cardTipMinor: 0,
      cashTipMinor: 0,
      display: { written: 'eur', code: 'EUR', exponent: 2 },
      bankUsd: 0.01,
      rate: 0.0001,
    },
    {
      currency: { written: 'kwd', code: 'KWD', exponent: 3 },
      participantCount: 2,
      items: [
        { minor: -10_000_000_000_000, claims: {}, offset: 0 },
        { minor: 1, claims: { b: true }, offset: 0 },
      ],
      cardTipMinor: 0,
      cashTipMinor: 0,
      display: { written: 'kwd', code: 'KWD', exponent: 3 },
      bankUsd: 0,
      rate: 0.0001,
    },
    {
      currency: { written: 'jpy', code: 'JPY', exponent: 0 },
      participantCount: 1,
      items: [
        { minor: -10_000_000_000_000, claims: {}, offset: 0 },
        { minor: 1, claims: { a: true }, offset: 0 },
      ],
      cardTipMinor: 0,
      cashTipMinor: 0,
      display: { written: 'usd', code: 'USD', exponent: 2 },
      bankUsd: 0,
      rate: 0,
    },
    {
      currency: { written: undefined, code: 'USD', exponent: 2 },
      participantCount: 1,
      items: [
        { minor: -10_000_000_000_000, claims: {}, offset: 0 },
        { minor: 1, claims: { a: true }, offset: 0 },
      ],
      cardTipMinor: 0,
      cashTipMinor: 0,
      display: { written: 'eur', code: 'EUR', exponent: 2 },
      bankUsd: 0,
      rate: 0,
    },
    {
      currency: { written: 'krw', code: 'KRW', exponent: 0 },
      participantCount: 1,
      items: [
        { minor: 0, claims: {}, offset: 0 },
        { minor: 1, claims: { a: true }, offset: 0 },
      ],
      cardTipMinor: 0,
      cashTipMinor: 0,
      display: { written: 'eur', code: 'EUR', exponent: 2 },
      bankUsd: 0,
      rate: 0.0001,
    },
  ];

  /** The receipt `exactPercent` makes of a currency, its decimals, a percent and a unit. */
  function exactPercentOf([code, exponent, percent, unit]: (typeof shrunkExactPercents)[number]) {
    return {
      currency: { written: code, code, exponent },
      participantCount: 1,
      items: [...itemsOf(percent * unit, { a: true }), ...itemsOf((100 - percent) * unit, {})],
      cardTipMinor: 0,
      cashTipMinor: 0,
      display: '',
      bankUsd: 0,
      rate: 0,
    } satisfies Receipt;
  }

  function percentOf(r: Receipt) {
    const snapshot = snapshotOf(r);
    return claimedPercent(snapshot.items, snapshot.participants, snapshot.currency);
  }

  /** A priced receipt of at least one item, every item claimed by a participant. */
  const allClaimed = fc
    .tuple(pricedReceipt, fc.record({ minor: price, claims, offset }), fc.nat())
    .map(([r, extra, extraAt]): Receipt => {
      const withExtra = withItem(r, extra, extraAt);
      return {
        ...withExtra,
        participantCount: Math.max(1, withExtra.participantCount),
        items: withExtra.items.map((item) => ({ ...item, claims: { ...item.claims, a: true } })),
      };
    });

  it('is 100 once every item is claimed', () => {
    fc.assert(
      fc.property(allClaimed, (r) => {
        expect(percentOf(r)).toBe(100);
      }),
    );
  });

  it('is the claimed share of the charges, leaving discounts out, rounded down and short of 100', () => {
    fc.assert(
      fc.property(fc.oneof(chargedAndUnclaimed, { arbitrary: exactPercent, weight: 3 }), (r) => {
        const charges = exactSum(r.items.map((item) => Math.max(0, item.minor)));
        const claimed = exactSum(
          r.items
            .filter((item) => claimantsOf(r, item).length > 0)
            .map((item) => Math.max(0, item.minor)),
        );
        const percent = percentOf(r) ?? NaN;
        expect(percent).toBeLessThanOrEqual(99);
        // Counted in BigInt, as 100 times the claimed charges can pass the safe integers.
        expect(BigInt(percent) * charges <= claimed * BigInt(100)).toBe(true);
        if (percent < 99) {
          expect(claimed * BigInt(100) < BigInt(percent + 1) * charges).toBe(true);
        }
      }),
      {
        examples: [
          // Found by a local run on #294.
          ...shrunkExactPercents.map((shrunk): readonly [Receipt] => [exactPercentOf(shrunk)]),
          // Found by a local run on #294.
          ...shrunkPastTheCap.map((shrunk): readonly [Receipt] => [shrunk]),
        ],
      },
    );
  });

  it('measures the share of items claimed, rounded down, when no item is priced above zero', () => {
    fc.assert(
      fc.property(noCharges, (r) => {
        const claimedCount = claimedCountOf(r);
        const exact = (claimedCount * 100) / r.items.length;
        const percent = percentOf(r) ?? NaN;
        expect(percent).toBeLessThanOrEqual(exact);
        expect(percent).toBeGreaterThan(exact - 1);
      }),
    );
  });
});
