import type { Participant, ParticipantId, ReceiptItem, RoomSnapshot } from './roomSnapshot';
import { amountOrZero } from '../money/amount';
import {
  type CurrencyCode,
  convertsTo,
  currencyCodeSchema,
  currencyExponent,
  fromMinor,
  toMinor,
} from '../money/currency';

/** The currency a bank charge is in, which totals show in when the room names no other. */
const BANK_CURRENCY = currencyCodeSchema.decode('USD');

/**
 * The currency a room's bank charge is in: its display currency when that converts the receipt, or
 * USD when it names none, or names the receipt's own currency.
 */
export function bankChargeCurrency({
  currency,
  displayCurrency,
}: Pick<RoomSnapshot, 'currency' | 'displayCurrency'>): CurrencyCode {
  return convertsTo(currency, displayCurrency) ? displayCurrency : BANK_CURRENCY;
}

export type PersonTotal = {
  readonly participant: RoomSnapshot['participants'][number];
  readonly itemsSubtotalMinor: number;
  readonly cardTipShareMinor: number;
  readonly cashTipShareMinor: number;
  readonly totalMinor: number;
  /** Amounts in major units of the receipt currency. */
  readonly itemsSubtotal: number;
  readonly cardTipShare: number;
  readonly cashTipShare: number;
  readonly total: number;
  /** Total in display-currency major units, or null when no conversion applies. */
  readonly converted: number | null;
};

/** A receipt's totals, as computeReceiptMath works them out from a snapshot. */
export type ReceiptMath = {
  readonly currency: CurrencyCode;
  readonly exponent: number;
  readonly displayCurrency: CurrencyCode | null;
  readonly itemsSubtotal: number;
  readonly cardTotal: number;
  readonly grandTotal: number;
  readonly effectiveRate: number | null;
  readonly isEstimatedRate: boolean;
  /** Each participant's totals, by participant id. */
  readonly perPerson: Readonly<Record<ParticipantId, PersonTotal>>;
};

/**
 * Splits `total` across `weights` proportionally using the largest-remainder method, in exact
 * integer arithmetic. `total` and each weight are whole minor units. It always sums to exactly
 * `total`, and is deterministic: of parts whose exact remainders are equal, the lowest index gets
 * a leftover unit first. Each share is NaN when `total` or a weight isn't a finite integer. No
 * receipt reaches that: `amountSchema` and `rateSchema` bound what one holds, so computeReceiptMath
 * passes finite integers only. It guards a caller that passes anything else.
 */
export function allocateMinor(total: number, weights: readonly number[]): readonly number[] {
  return allocate(total, weights, (weight) => weight).map(({ share }) => share);
}

/** Each of `parts` with its share of `total`, split by `weightOf` as allocateMinor splits it. */
function allocate<T>(
  total: number,
  parts: readonly T[],
  weightOf: (part: T) => number,
): readonly { readonly part: T; readonly share: number }[] {
  const weighted = parts.map((part) => ({ part, weight: weightOf(part) }));
  if (![total, ...weighted.map(({ weight }) => weight)].every(Number.isInteger)) {
    return parts.map((part) => ({ part, share: Number.NaN }));
  }
  // BigInt, since `total * weight` passes Number.MAX_SAFE_INTEGER for amounts a receipt can hold.
  const weightSum = weighted.reduce((sum, { weight }) => sum + BigInt(weight), BigInt(0));
  if (weightSum <= BigInt(0)) return parts.map((part) => ({ part, share: 0 }));
  const exact = weighted.map(({ part, weight }, index) => {
    const product = BigInt(total) * BigInt(weight);
    // `%` keeps the sign of `product`, so a negative product's remainder is moved into [0, weightSum).
    const remainder = ((product % weightSum) + weightSum) % weightSum;
    return { part, index, share: (product - remainder) / weightSum, remainder };
  });
  const leftover = Number(BigInt(total) - exact.reduce((sum, { share }) => sum + share, BigInt(0)));
  // The `leftover` parts with the largest remainders get one more unit each, then go back in order.
  // Parts with equal remainders keep index order with no tie-break: `exact` is in index order, and
  // since ES2019 `sort` is stable (https://tc39.es/ecma262/#sec-sortindexedproperties).
  return exact
    .sort((a, b) => Number(b.remainder - a.remainder))
    .map(({ part, index, share }, rank) => ({
      part,
      index,
      share: Number(rank < leftover ? share + BigInt(1) : share),
    }))
    .sort((a, b) => a.index - b.index)
    .map(({ part, share }) => ({ part, share }));
}

/** One claimant's share of an item, in minor units of the receipt currency. */
export type ItemShare = {
  readonly participant: Participant;
  readonly minor: number;
};

/** A receipt item, with what each of its claimants is charged for it. */
export type SharedItem = {
  readonly item: ReceiptItem;
  readonly shares: readonly ItemShare[];
};

/** The participants who claim an item, in the participants' order. */
function claimantsOf(item: ReceiptItem, participants: readonly Participant[]) {
  return participants.filter((person) => item.claims[person.id] === true);
}

/**
 * Whether one of `participants` claims the item. A claim by anyone else, such as someone who has
 * left the room, doesn't count, as no one is charged for it.
 */
export function isClaimed(item: ReceiptItem, participants: readonly Participant[]): boolean {
  return claimantsOf(item, participants).length > 0;
}

/**
 * How much of a receipt's items `participants` claim, as a whole percent for a progress bar, or
 * null when there are no items. It's the claimed share of the items priced above zero, in minor
 * units of `currency`, so a discount line counts toward neither the claimed amount nor the total.
 * With no item priced above zero, such as only free items or discounts, it's the share of the
 * items that are claimed. It rounds down, and stays at 99 at most while any item, a discount
 * included, is unclaimed, so it reaches 100 only once every item is claimed.
 */
export function claimedPercent(
  items: readonly ReceiptItem[],
  participants: readonly Participant[],
  currency: CurrencyCode,
): number | null {
  if (items.length === 0) return null;
  const unclaimed = items.filter((item) => !isClaimed(item, participants));
  if (unclaimed.length === 0) return 100;
  const totalMinor = chargesMinor(items, currency);
  const percent =
    totalMinor > 0
      ? floorPercent(totalMinor - chargesMinor(unclaimed, currency), totalMinor)
      : floorPercent(items.length - unclaimed.length, items.length);
  return Math.min(99, percent);
}

/** How much of a receipt is claimed: the bar's percent, and the unclaimed amount beside it. */
export type ClaimProgress = {
  /** claimedPercent's percent. */
  readonly percent: number;
  /**
   * The amounts of the items priced above zero that no participant claims, as isClaimed decides,
   * in major units of the currency. An unclaimed discount isn't taken off it.
   */
  readonly unclaimed: number;
  /** How many items no participant claims, discounts and free items included. */
  readonly unclaimedItems: number;
};

/**
 * How much of the receipt is claimed, or null when it has no items. The percent and the amount
 * come from one place, so the bar and the text beside it can't disagree.
 */
export function claimProgress(
  items: readonly ReceiptItem[],
  participants: readonly Participant[],
  currency: CurrencyCode,
): ClaimProgress | null {
  const percent = claimedPercent(items, participants, currency);
  if (percent === null) return null;
  const unclaimed = items.filter((item) => !isClaimed(item, participants));
  return {
    percent,
    unclaimed: fromMinor(chargesMinor(unclaimed, currency), currency),
    unclaimedItems: unclaimed.length,
  };
}

/** `part` as a whole percent of `whole`, rounded down. Both are integers, and `whole` is positive. */
function floorPercent(part: number, whole: number) {
  return Math.floor((part * 100) / whole);
}

/**
 * Splits the item at `itemIndex` of a receipt equally between the participants who claim it, in
 * minor units of `currency`, as computeReceiptMath charges them. Leftover units go to claimants in
 * a rotating order that starts one further along for each item, so identical items even out. The
 * shares come in the participants' order and add up to exactly the item's amount; an item no one
 * claims has none.
 */
export function splitItemMinor(
  item: ReceiptItem,
  itemIndex: number,
  participants: readonly Participant[],
  currency: CurrencyCode,
): readonly ItemShare[] {
  const itemMinor = toMinor(amountOrZero(item.eur), currency);
  const claimants = claimantsOf(item, participants);
  if (claimants.length === 0) return [];
  const base = Math.floor(itemMinor / claimants.length);
  const extra = itemMinor - base * claimants.length;
  return claimants.map((participant, index) => {
    const position = (index - (itemIndex % claimants.length) + claimants.length) % claimants.length;
    return { participant, minor: base + (position < extra ? 1 : 0) };
  });
}

/**
 * Each of a receipt's `items`, in order, with its claimants' shares as splitItemMinor splits them
 * and computeReceiptMath charges them. An item's leftover units turn on its position, so pass all
 * of the receipt's items in the order the receipt holds them, not a filtered list.
 */
export function shareItems(
  items: readonly ReceiptItem[],
  participants: readonly Participant[],
  currency: CurrencyCode,
): readonly SharedItem[] {
  return items.map((item, itemIndex) => ({
    item,
    shares: splitItemMinor(item, itemIndex, participants, currency),
  }));
}

export function computeReceiptMath(snapshot: RoomSnapshot): ReceiptMath {
  const { currency } = snapshot;
  const exp = currencyExponent(currency);
  // Filled in place below, as a local working value; ReceiptMath gives callers each total as readonly.
  const perPerson: Record<ParticipantId, { -readonly [K in keyof PersonTotal]: PersonTotal[K] }> =
    {};

  const itemShares = shareItems(snapshot.items, snapshot.participants, currency).flatMap(
    ({ shares }) => shares,
  );
  snapshot.participants.forEach((participant) => {
    perPerson[participant.id] = {
      participant,
      itemsSubtotalMinor: itemShares
        .filter((share) => share.participant.id === participant.id)
        .reduce((sum, { minor }) => sum + minor, 0),
      cardTipShareMinor: 0,
      cashTipShareMinor: 0,
      totalMinor: 0,
      itemsSubtotal: 0,
      cardTipShare: 0,
      cashTipShare: 0,
      total: 0,
      converted: null,
    };
  });

  const itemsSubtotalMinor = subtotalMinor(snapshot.items, currency);
  const people = Object.values(perPerson);
  const cardTipMinor = toMinor(amountOrZero(snapshot.cardTipEur), currency);
  const cashTipMinor = toMinor(amountOrZero(snapshot.cashTipEur), currency);
  allocate(cardTipMinor, people, (person) => person.itemsSubtotalMinor).forEach(
    ({ part: person, share }) => {
      person.cardTipShareMinor = share;
    },
  );
  allocate(cashTipMinor, people, (person) => person.itemsSubtotalMinor).forEach(
    ({ part: person, share }) => {
      person.cashTipShareMinor = share;
    },
  );
  people.forEach((person) => {
    person.totalMinor =
      person.itemsSubtotalMinor + person.cardTipShareMinor + person.cashTipShareMinor;
  });

  const cardTotalMinor = itemsSubtotalMinor + cardTipMinor;
  const cardTotal = fromMinor(cardTotalMinor, currency);

  const conversion = conversionOf(snapshot, cardTotal);
  if (conversion.kind === 'converting') {
    const { displayCurrency, effectiveRate } = conversion;
    const grandMinor = people.reduce((sum, person) => sum + person.totalMinor, 0);
    const convertedMinor = toMinor(
      fromMinor(grandMinor, currency) * effectiveRate,
      displayCurrency,
    );
    allocate(convertedMinor, people, (person) => person.totalMinor).forEach(
      ({ part: person, share }) => {
        person.converted = fromMinor(share, displayCurrency);
      },
    );
  }

  people.forEach((person) => {
    person.itemsSubtotal = fromMinor(person.itemsSubtotalMinor, currency);
    person.cardTipShare = fromMinor(person.cardTipShareMinor, currency);
    person.cashTipShare = fromMinor(person.cashTipShareMinor, currency);
    person.total = fromMinor(person.totalMinor, currency);
  });

  return {
    currency,
    exponent: exp,
    displayCurrency: conversion.kind === 'converting' ? conversion.displayCurrency : null,
    itemsSubtotal: fromMinor(itemsSubtotalMinor, currency),
    cardTotal,
    grandTotal: fromMinor(cardTotalMinor + cashTipMinor, currency),
    effectiveRate: conversion.kind === 'converting' ? conversion.effectiveRate : null,
    isEstimatedRate: conversion.kind === 'converting' ? conversion.isEstimatedRate : true,
    perPerson,
  };
}

/** The items' amounts added up in minor units of `currency`, each rounded to a minor unit first. */
function subtotalMinor(items: readonly ReceiptItem[], currency: CurrencyCode) {
  return items.reduce((sum, item) => sum + toMinor(amountOrZero(item.eur), currency), 0);
}

/**
 * The amounts of the items priced above zero added up, as subtotalMinor adds them, leaving out
 * free items and discount lines.
 */
function chargesMinor(items: readonly ReceiptItem[], currency: CurrencyCode) {
  return items.reduce(
    (sum, item) => sum + Math.max(0, toMinor(amountOrZero(item.eur), currency)),
    0,
  );
}

/** Whether a receipt's totals are shown in another currency, and at what rate. */
type Conversion =
  | { readonly kind: 'none' }
  | {
      readonly kind: 'converting';
      readonly displayCurrency: CurrencyCode;
      readonly effectiveRate: number;
      /** False when the rate comes from the bank charge, true when it's the stored rate. */
      readonly isEstimatedRate: boolean;
    };

/**
 * Chooses the currency to show a receipt's totals in, and the rate to convert them at. The display
 * currency is the one the room set, else the bank charge's currency when a bank charge is entered:
 * one equal to the receipt's own currency counts as none. The rate is the bank charge over the card
 * total when both are above zero, else the stored rate. There's no conversion to the receipt's own
 * currency, nor without a rate above zero.
 */
function conversionOf(
  snapshot: Pick<RoomSnapshot, 'currency' | 'displayCurrency' | 'bankUsd' | 'rate'>,
  cardTotal: number,
): Conversion {
  const bankCharge = amountOrZero(snapshot.bankUsd);
  const displayCurrency = bankCharge > 0 ? bankChargeCurrency(snapshot) : snapshot.displayCurrency;
  if (!convertsTo(snapshot.currency, displayCurrency)) return { kind: 'none' };
  if (bankCharge > 0 && cardTotal > 0) {
    return {
      kind: 'converting',
      displayCurrency,
      effectiveRate: bankCharge / cardTotal,
      isEstimatedRate: false,
    };
  }
  if (snapshot.rate !== null) {
    return {
      kind: 'converting',
      displayCurrency,
      effectiveRate: snapshot.rate,
      isEstimatedRate: true,
    };
  }
  return { kind: 'none' };
}
