import { amountOrZero } from '@/domain/money/amount';
import {
  type CurrencyCode,
  convertsTo,
  currencyExponent,
  fromMinor,
  toMinor,
} from '@/domain/money/currency';

import { type ParticipantId } from './participantId';
import {
  type Participant,
  type ReceiptItem,
  type RoomSnapshot,
  type TipFallback,
  bankChargeCurrency,
} from './roomSnapshot';

export type PersonTotal = {
  readonly participant: RoomSnapshot['participants'][number];
  readonly itemsSubtotalMinor: number;
  readonly taxShareMinor: number;
  readonly serviceChargeShareMinor: number;
  readonly cardTipShareMinor: number;
  readonly cashTipShareMinor: number;
  readonly totalMinor: number;
  /** Amounts in major units of the receipt currency. */
  readonly itemsSubtotal: number;
  readonly taxShare: number;
  readonly serviceChargeShare: number;
  readonly cardTipShare: number;
  readonly cashTipShare: number;
  readonly total: number;
  /** Total in display-currency major units, or null when no conversion applies. */
  readonly converted: number | null;
};

/** Which of a receipt's tips didn't decode: the card tip or the cash tip. */
export type UnreadableTip = 'card' | 'cash';

/** A receipt's totals, as computeReceiptMath works them out from a snapshot. */
export type ReceiptMath = {
  readonly currency: CurrencyCode;
  readonly exponent: number;
  readonly displayCurrency: CurrencyCode | null;
  readonly itemsSubtotal: number;
  /** The receipt's tax and service charge, each 0 when there's none or it didn't decode. */
  readonly tax: number;
  readonly serviceCharge: number;
  /** What went on the card: the items, tax, service charge and card tip. */
  readonly cardTotal: number;
  readonly grandTotal: number;
  readonly effectiveRate: number | null;
  readonly isEstimatedRate: boolean;
  /**
   * The tips no one is charged, in major units of the receipt currency: both tips when the tip
   * split leaves them unassigned, else 0. The grand total still counts them.
   */
  readonly unassignedTip: number;
  /** The tax and the service charge no one is charged, as `unassignedTip` counts the tips. */
  readonly unassignedTax: number;
  readonly unassignedServiceCharge: number;
  /**
   * The tips that didn't decode, card first: the totals and each share of them count each as 0, so
   * the room can say beside them that it couldn't read the tip.
   */
  readonly unreadableTips: readonly UnreadableTip[];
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

/**
 * Each of `parts` with its share of `total`, split by `weightOf` as allocateMinor splits it, except
 * that of parts whose exact remainders are equal, the leftover units go round the parts with a
 * weight other than 0, in order, starting at the one `start` places along, counted modulo how many
 * there are. Only they can get one, so a part that weighs nothing takes no place in the turn.
 */
function allocate<T>(
  total: number,
  parts: readonly T[],
  weightOf: (part: T) => number,
  start = 0,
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
  // Of parts with equal remainders, the one fewest places on from `start` among the parts with a
  // weight goes first; a part that weighs nothing, which never gets a unit, goes after them all.
  const turn = exact.filter(({ index }) => (weighted[index]?.weight ?? 0) !== 0);
  const count = turn.length;
  const first = ((start % count) + count) % count;
  const places = new Map(turn.map(({ index }, at) => [index, (at - first + count) % count]));
  function place(index: number) {
    return places.get(index) ?? count + index;
  }
  return exact
    .sort((a, b) =>
      a.remainder === b.remainder
        ? place(a.index) - place(b.index)
        : Number(b.remainder - a.remainder),
    )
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

/**
 * `part` as a whole percent of `whole`, rounded down. Both are integers, and `whole` is positive.
 * BigInt, since `part * 100` passes Number.MAX_SAFE_INTEGER for charges a seed can hold.
 */
function floorPercent(part: number, whole: number) {
  return Number((BigInt(part) * BigInt(100)) / BigInt(whole));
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

/** The tip split's fallback the room uses, until a setting lets it choose. */
const DEFAULT_TIP_FALLBACK: TipFallback = 'evenAmongClaimers';

/**
 * Works out a receipt's totals and each participant's share of them. Each participant pays their
 * shares of the items they claim, and a share of the tax, the service charge and each tip, each
 * weighted by their gross charges: their shares of the items priced above zero, before discounts.
 * When no participant has charges, `tipFallback` decides who those go to, as TipFallback says; the
 * room uses `evenAmongClaimers`.
 */
export function computeReceiptMath(
  snapshot: RoomSnapshot,
  tipFallback: TipFallback = DEFAULT_TIP_FALLBACK,
): ReceiptMath {
  const { currency } = snapshot;
  const exp = currencyExponent(currency);
  // Filled in place below, as a local working value; ReceiptMath gives callers each total as readonly.
  const perPerson: Record<ParticipantId, { -readonly [K in keyof PersonTotal]: PersonTotal[K] }> =
    {};

  const shared = shareItems(snapshot.items, snapshot.participants, currency);
  const itemShares = shared.flatMap(({ shares }) => shares);
  snapshot.participants.forEach((participant) => {
    perPerson[participant.id] = {
      participant,
      itemsSubtotalMinor: sharesOf(itemShares, participant),
      taxShareMinor: 0,
      serviceChargeShareMinor: 0,
      cardTipShareMinor: 0,
      cashTipShareMinor: 0,
      totalMinor: 0,
      itemsSubtotal: 0,
      taxShare: 0,
      serviceChargeShare: 0,
      cardTipShare: 0,
      cashTipShare: 0,
      total: 0,
      converted: null,
    };
  });

  const itemsSubtotalMinor = subtotalMinor(snapshot.items, currency);
  const people = Object.values(perPerson);
  const taxMinor = toMinor(amountOrZero(snapshot.tax), currency);
  const serviceChargeMinor = toMinor(amountOrZero(snapshot.serviceCharge), currency);
  const cardTipMinor = toMinor(amountOrZero(snapshot.cardTipEur), currency);
  const cashTipMinor = toMinor(amountOrZero(snapshot.cashTipEur), currency);
  // With no weights, the tax, service charge and tips are unassigned: every weight is 0, so
  // allocate gives everyone 0.
  const weights = proportionalWeights(shared, snapshot.participants, currency, tipFallback);
  function weightOf(person: { readonly participant: Participant }) {
    return weights?.get(person.participant.id) ?? 0;
  }
  // Each split's leftover units start where the last one's ended, so with equal weights no one gets
  // more than one unit more than anyone else across the four, as money.md asks. With equal weights
  // a split's leftover is its amount modulo the number of people it goes round, so the earlier
  // amounts' sum says where the next starts.
  const splits = [
    [taxMinor, 'taxShareMinor'],
    [serviceChargeMinor, 'serviceChargeShareMinor'],
    [cardTipMinor, 'cardTipShareMinor'],
    [cashTipMinor, 'cashTipShareMinor'],
  ] as const;
  splits.reduce((start, [amountMinor, key]) => {
    allocate(amountMinor, people, weightOf, start).forEach(({ part: person, share }) => {
      person[key] = share;
    });
    return start + amountMinor;
  }, 0);
  people.forEach((person) => {
    person.totalMinor =
      person.itemsSubtotalMinor +
      person.taxShareMinor +
      person.serviceChargeShareMinor +
      person.cardTipShareMinor +
      person.cashTipShareMinor;
  });

  const cardTotalMinor = itemsSubtotalMinor + taxMinor + serviceChargeMinor + cardTipMinor;
  const cardTotal = fromMinor(cardTotalMinor, currency);

  const conversion = conversionOf(snapshot, cardTotal);
  if (conversion.kind === 'converting') {
    const { displayCurrency, effectiveRate } = conversion;
    const grandMinor = people.reduce((sum, person) => sum + person.totalMinor, 0);
    // The converted total and its shares are finite, but they're exact only while the total is a
    // safe integer in the display currency's minor units. Past `Number.MAX_SAFE_INTEGER`, which
    // takes amounts near the limit at an extreme rate, their last digits round, by less than one
    // part in 10^15. The owner accepted that on #294, rather than bounding the rate by the amounts.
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
    person.taxShare = fromMinor(person.taxShareMinor, currency);
    person.serviceChargeShare = fromMinor(person.serviceChargeShareMinor, currency);
    person.cardTipShare = fromMinor(person.cardTipShareMinor, currency);
    person.cashTipShare = fromMinor(person.cashTipShareMinor, currency);
    person.total = fromMinor(person.totalMinor, currency);
  });

  return {
    currency,
    exponent: exp,
    displayCurrency: conversion.kind === 'converting' ? conversion.displayCurrency : null,
    itemsSubtotal: fromMinor(itemsSubtotalMinor, currency),
    tax: fromMinor(taxMinor, currency),
    serviceCharge: fromMinor(serviceChargeMinor, currency),
    cardTotal,
    grandTotal: fromMinor(cardTotalMinor + cashTipMinor, currency),
    effectiveRate: conversion.kind === 'converting' ? conversion.effectiveRate : null,
    isEstimatedRate: conversion.kind === 'converting' ? conversion.isEstimatedRate : true,
    ...unassignedOf(
      weights === null,
      { taxMinor, serviceChargeMinor, tipMinor: cardTipMinor + cashTipMinor },
      currency,
    ),
    unreadableTips: unreadableTipsOf(snapshot),
    perPerson,
  };
}

/**
 * The tax, service charge and tips no one is charged, in major units of `currency`: each in full
 * when the split leaves them unassigned, else 0.
 */
function unassignedOf(
  unassigned: boolean,
  {
    taxMinor,
    serviceChargeMinor,
    tipMinor,
  }: { readonly taxMinor: number; readonly serviceChargeMinor: number; readonly tipMinor: number },
  currency: CurrencyCode,
): Pick<ReceiptMath, 'unassignedTax' | 'unassignedServiceCharge' | 'unassignedTip'> {
  if (!unassigned) return { unassignedTax: 0, unassignedServiceCharge: 0, unassignedTip: 0 };
  return {
    unassignedTax: fromMinor(taxMinor, currency),
    unassignedServiceCharge: fromMinor(serviceChargeMinor, currency),
    unassignedTip: fromMinor(tipMinor, currency),
  };
}

/** Which of the snapshot's tips didn't decode, card first, as ReceiptMath's `unreadableTips`. */
function unreadableTipsOf(
  snapshot: Pick<RoomSnapshot, 'cardTipEur' | 'cashTipEur'>,
): readonly UnreadableTip[] {
  return [
    ...(snapshot.cardTipEur.kind === 'invalid' ? (['card'] as const) : []),
    ...(snapshot.cashTipEur.kind === 'invalid' ? (['cash'] as const) : []),
  ];
}

/** The items' amounts added up in minor units of `currency`, each rounded to a minor unit first. */
function subtotalMinor(items: readonly ReceiptItem[], currency: CurrencyCode) {
  return items.reduce((sum, item) => sum + toMinor(amountOrZero(item.eur), currency), 0);
}

/**
 * Whether an item is a charge: priced above zero in minor units of `currency`, so neither free nor a
 * discount line.
 */
function isCharge(item: ReceiptItem, currency: CurrencyCode) {
  return toMinor(amountOrZero(item.eur), currency) > 0;
}

/** The amounts of the charges among `items` added up, as subtotalMinor adds them. */
function chargesMinor(items: readonly ReceiptItem[], currency: CurrencyCode) {
  return subtotalMinor(
    items.filter((item) => isCharge(item, currency)),
    currency,
  );
}

/** What `participant`'s shares among `shares` add up to, in minor units. */
function sharesOf(shares: readonly ItemShare[], participant: Participant) {
  return shares
    .filter((share) => share.participant.id === participant.id)
    .reduce((sum, { minor }) => sum + minor, 0);
}

/**
 * Each participant's weight in the split of a tip, the tax or the service charge, by participant
 * id, or null when it's left unassigned. The weight is the participant's gross charges: their
 * shares of the charges, as isCharge decides, in `shared`. When no participant has charges,
 * `fallback` decides, as TipFallback says.
 */
function proportionalWeights(
  shared: readonly SharedItem[],
  participants: readonly Participant[],
  currency: CurrencyCode,
  fallback: TipFallback,
): ReadonlyMap<ParticipantId, number> | null {
  const chargeShares = shared
    .filter(({ item }) => isCharge(item, currency))
    .flatMap(({ shares }) => shares);
  const charges = new Map(
    participants.map((participant) => [participant.id, sharesOf(chargeShares, participant)]),
  );
  // A share of a charge is never below zero, so any charges above zero make a positive sum.
  if ([...charges.values()].some((minor) => minor > 0)) return charges;
  switch (fallback) {
    case 'evenAmongClaimers': {
      const claimers = new Set(
        shared.flatMap(({ shares }) => shares.map(({ participant }) => participant.id)),
      );
      if (claimers.size === 0) return null;
      return new Map(
        participants.map((participant) => [participant.id, claimers.has(participant.id) ? 1 : 0]),
      );
    }
    case 'unassigned':
      return null;
    default: {
      const unhandled: never = fallback;
      return unhandled;
    }
  }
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
