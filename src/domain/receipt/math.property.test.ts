import fc from 'fast-check';
import { currencyCodeSchema } from '../money/currency';
import { describe, expect, it } from 'vitest';
import {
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
} from './math';
import type { DeepReadonly } from '@/utils/types/deepReadonly';
import { MAX_MINOR, MAX_RATE, maxAmount } from '../money/amount';
import { MAX_ITEMS } from './receiptSeed';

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
  return participantIdSchema.parse(`p-${label}`);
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
  cardTipMinor: fc.oneof(fc.constant(0), minor),
  cashTipMinor: fc.oneof(fc.constant(0), minor),
  display: displayCurrency,
  bankUsd: fc.oneof(fc.constant(0), fc.double({ min: 0.01, max: 100_000, noNaN: true })),
  rate: fc.oneof(fc.constant(0), fc.double({ min: 0.0001, max: 10_000, noNaN: true })),
});

type Receipt = DeepReadonly<typeof receipt extends fc.Arbitrary<infer R> ? R : never>;

function major(amountMinor: number, exponent: number) {
  return amountMinor / 10 ** exponent;
}

function snapshotOf(r: Receipt): RoomSnapshot {
  const participants = ids
    .slice(0, r.participantCount)
    .map((id, colorIdx) => ({ id: idOf(id), name: id.toUpperCase(), colorIdx }));
  const meta = roomMetaSchema.parse({
    title: 'Receipt',
    address: '',
    phone: '',
    website: '',
    purchasedAt: '',
    mealType: '',
    cardTipEur: major(r.cardTipMinor, r.currency.exponent),
    cashTipEur: major(r.cashTipMinor, r.currency.exponent),
    bankUsd: r.bankUsd,
    currency: r.currency.written,
    displayCurrency: typeof r.display === 'string' ? r.display : r.display.written,
    rate: r.rate,
    rateDate: '',
  });
  return {
    ...meta,
    connection: { status: 'connected' },
    peers: [],
    participants,
    items: r.items.map((item, order) => ({
      id: itemIdSchema.parse(`item-${order}`),
      // Each price is read against the receipt's currency, as the room reads it.
      ...receiptItemFieldsSchema(meta.currency).parse({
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

/** A receipt whose items may be free or discounts, so its total may be zero or below. */
const pricedReceipt = fc
  .tuple(receipt, fc.array(price, { minLength: 6, maxLength: 6 }))
  .map(([r, prices]): Receipt => ({
    ...r,
    items: r.items.map((item, index) => ({ ...item, minor: prices[index] ?? 0 })),
  }));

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

  it('shares add up exactly to the claimed items and both tips', () => {
    fc.assert(
      fc.property(receipt, (r) => {
        const result = computeReceiptMath(snapshotOf(r));
        const people = Object.values(result.perPerson);
        const claimedMinor = sum(
          r.items.filter((item) => claimantsOf(r, item).length > 0).map((item) => item.minor),
        );
        const anyoneOwes = claimedMinor > 0;
        expect(sum(people.map((p) => p.itemsSubtotalMinor))).toBe(claimedMinor);
        expect(sum(people.map((p) => p.cardTipShareMinor))).toBe(anyoneOwes ? r.cardTipMinor : 0);
        expect(sum(people.map((p) => p.cashTipShareMinor))).toBe(anyoneOwes ? r.cashTipMinor : 0);
        people.forEach((p) => {
          expect(p.totalMinor).toBe(
            p.itemsSubtotalMinor + p.cardTipShareMinor + p.cashTipShareMinor,
          );
        });
        expect(Object.keys(result.perPerson)).toEqual(ids.slice(0, r.participantCount).map(idOf));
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

  it('splits each tip in proportion to what each person claimed', () => {
    fc.assert(
      fc.property(receipt, (r) => {
        const people = Object.values(computeReceiptMath(snapshotOf(r)).perPerson);
        const claimedMinor = sum(people.map((p) => p.itemsSubtotalMinor));
        if (claimedMinor === 0) return;
        people.forEach((p) => {
          const portion = p.itemsSubtotalMinor / claimedMinor;
          expect(Math.abs(p.cardTipShareMinor - r.cardTipMinor * portion)).toBeLessThan(1);
          expect(Math.abs(p.cashTipShareMinor - r.cashTipMinor * portion)).toBeLessThan(1);
        });
      }),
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
        const cardTotalMinor = sum(r.items.map((item) => item.minor)) + r.cardTipMinor;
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
const withinLimit = fc.oneof(
  fc.constantFrom(MAX_MINOR, -MAX_MINOR, 0),
  fc.integer({ min: -MAX_MINOR, max: MAX_MINOR }),
);

/** KWD's limit, the least of the display currencies `displayCurrency` gives a bank charge in. */
const bankLimit = maxAmount(currencyCodeSchema.decode('KWD'));

/**
 * Any receipt the schema accepts: up to `MAX_ITEMS` items, any of them claimed, each amount within
 * its currency's limit, `MAX_MINOR` minor units, free items and discounts included, and any
 * conversion. Every amount is whole minor units, as the split counts it.
 */
const receiptWithinLimit = anyDecimals.chain((currency) =>
  fc.record({
    currency: fc.constant(currency),
    participantCount: fc.integer({ min: 0, max: ids.length }),
    items: fc.oneof(
      fc.array(fc.record({ minor: withinLimit, claims, offset: fc.constant(0) }), {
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
    cardTipMinor: withinLimit,
    cashTipMinor: withinLimit,
    display: displayCurrency,
    bankUsd: fc.oneof(fc.constant(0), fc.double({ min: -bankLimit, max: bankLimit, noNaN: true })),
    rate: fc.oneof(
      fc.constant(0),
      fc.double({ min: Number.MIN_VALUE, max: MAX_RATE, noNaN: true }),
    ),
  }),
);

/**
 * A receipt the schema accepts in which no participant claims a discount, so no one's items come to
 * less than zero. An unclaimed discount, a stranger's claim aside, still lowers the total. A claimed
 * discount can make a tip share pass the safe integers, which #295 tracks: splitting tips by gross
 * charges will let the tip property take any receipt.
 */
const receiptWithinLimitNoClaimedDiscount = receiptWithinLimit.map((r): Receipt => ({
  ...r,
  items: r.items.map((item) =>
    item.minor < 0 ? { ...item, claims: { stranger: item.claims.stranger ?? false } } : item,
  ),
}));

/** `values` added up exactly, past `Number.MAX_SAFE_INTEGER` if need be. */
function exactSum(values: readonly number[]) {
  return values.reduce((total, value) => total + BigInt(value), BigInt(0));
}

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
        // No amount reaches allocate's guard, which gives NaN for one that isn't finite.
        Object.values(result.perPerson).forEach((p) => {
          expect(p.converted === null || Number.isFinite(p.converted)).toBe(true);
        });
      }),
    );
  });

  it('splits tips into shares that are safe integers adding up exactly, when no participant claims a discount', () => {
    fc.assert(
      fc.property(receiptWithinLimitNoClaimedDiscount, (r) => {
        const people = Object.values(computeReceiptMath(snapshotOf(r)).perPerson);
        const claimedMinor = exactSum(
          r.items.filter((item) => claimantsOf(r, item).length > 0).map((item) => item.minor),
        );
        const anyoneOwes = claimedMinor > BigInt(0);
        const cardTip = BigInt(anyoneOwes ? r.cardTipMinor : 0);
        const cashTip = BigInt(anyoneOwes ? r.cashTipMinor : 0);
        people.forEach((p) => {
          expect(
            [p.itemsSubtotalMinor, p.cardTipShareMinor, p.cashTipShareMinor, p.totalMinor].every(
              Number.isSafeInteger,
            ),
          ).toBe(true);
        });
        expect(exactSum(people.map((p) => p.cardTipShareMinor))).toBe(cardTip);
        expect(exactSum(people.map((p) => p.cashTipShareMinor))).toBe(cashTip);
        expect(exactSum(people.map((p) => p.totalMinor))).toBe(claimedMinor + cardTip + cashTip);
      }),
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

  /** A priced receipt with an item priced above zero, claimed or not, and an item no participant claims. */
  const chargedAndUnclaimed = fc
    .tuple(
      pricedReceipt,
      fc.record({ minor: fc.integer({ min: 1, max: 1_000_000 }), claims, offset }),
      fc.record({ minor: price, claims: noClaims, offset }),
      fc.nat(),
      fc.nat(),
    )
    .map(([r, charge, unclaimed, chargeAt, unclaimedAt]) =>
      withItem(withItem(r, charge, chargeAt), unclaimed, unclaimedAt),
    );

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

  /** What the generator knows of a receipt: its charges, the claimed part of them, and how many items are claimed. */
  function claimsOf(r: Receipt) {
    const claimed = r.items.filter((item) => claimantsOf(r, item).length > 0);
    return {
      chargesMinor: chargesOf(r.items),
      claimedChargesMinor: chargesOf(claimed),
      claimedCount: claimed.length,
    };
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
      fc.property(chargedAndUnclaimed, (r) => {
        const { chargesMinor, claimedChargesMinor } = claimsOf(r);
        const exact = Math.min(99, (claimedChargesMinor * 100) / chargesMinor);
        const percent = percentOf(r) ?? NaN;
        expect(percent).toBeLessThanOrEqual(exact);
        expect(percent).toBeGreaterThan(exact - 1);
      }),
    );
  });

  it('measures the share of items claimed, rounded down, when no item is priced above zero', () => {
    fc.assert(
      fc.property(noCharges, (r) => {
        const { claimedCount } = claimsOf(r);
        const exact = (claimedCount * 100) / r.items.length;
        const percent = percentOf(r) ?? NaN;
        expect(percent).toBeLessThanOrEqual(exact);
        expect(percent).toBeGreaterThan(exact - 1);
      }),
    );
  });
});
