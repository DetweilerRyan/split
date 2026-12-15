import { useRef, useState } from 'react';

import type { TimeZone } from '@/domain/locale/locale';
import type { Rate } from '@/domain/money/amount';
import { type CurrencyCode, convertsTo } from '@/domain/money/currency';
import type { RateDate } from '@/domain/money/rateDate';

import {
  type CheckRecord,
  type Clock,
  type FetchRate,
  NO_RATE_MESSAGE,
  type RateFetcher,
  type RateState,
  type RefreshEnd,
  type RoomRate,
  rateState,
  refreshEnded,
  refreshStatus,
  refreshTarget,
  type Reply,
  typedRateDate,
} from './exchangeRateState';

/** The room's rate that `useExchangeRate` changes, where it gets rates, and its clock. */
export type UseExchangeRateDeps = {
  readonly store: {
    /** The room's rate now, which a refresh starts from, and checks a reply against. */
    readonly getSnapshot: () => RoomRate;
    readonly setMeta: (key: 'currency', value: CurrencyCode) => void;
    /** Writes the exchange, with `base`, the receipt's currency its rate is from. */
    readonly setExchangeRate: (
      base: CurrencyCode,
      displayCurrency: CurrencyCode | null,
      rate: Rate | null,
      rateDate: RateDate | null,
    ) => void;
  };
  readonly rateFetcher: RateFetcher;
  readonly now: Clock;
};

/**
 * Changing the receipt's currency, the currency it's shown in, and the rate between them. A new
 * display currency's rate comes from `deps.rateFetcher`, and `deps.now` tells the time.
 */
export function useExchangeRate(
  deps: UseExchangeRateDeps,
  snapshot: RoomRate,
  showToast: (message: string) => void,
  /** The person's time zone, which dates a rate they type. */
  timeZone: TimeZone,
) {
  const { store, rateFetcher, now } = deps;
  const [ended, setEnded] = useState<RefreshEnd | null>(null);
  const [checked, setChecked] = useState<CheckRecord | null>(null);
  // The room's rates that refreshes are out for, one per request, each removed when its request
  // ends however it ends. The ref lets a second press, even before the next render, send no second
  // request for the same rate; the state, which always holds the same list, is what renders.
  const outNow = useRef<readonly RateState[]>([]);
  const [out, setOut] = useState<readonly RateState[]>([]);
  const refresh = refreshStatus(ended, checked, out, rateState(snapshot));

  // Shows the receipt in `code`, at the rate `fetchRate` gets from `base`.
  async function showIn(code: CurrencyCode | null, base: CurrencyCode, fetchRate: FetchRate) {
    if (!convertsTo(base, code)) {
      store.setExchangeRate(base, null, null, null);
      return;
    }
    store.setExchangeRate(base, code, null, null);
    const result = await fetchRate(base, code);
    if (result !== null) store.setExchangeRate(base, code, result.rate, result.date);
    else showToast(NO_RATE_MESSAGE);
  }

  function changeDisplayCurrency(code: CurrencyCode | null) {
    return showIn(code, snapshot.currency, rateFetcher.get);
  }

  // Asks the provider again for the rate to the display currency, unless a refresh of the same rate
  // is already out. The rate shown stays until a new one arrives, and stays if none does, or if the
  // reply is for a rate the room no longer has. A reply that arrives after the editor has gone is
  // still written to the room; React ignores the rest.
  async function refreshRate() {
    const room = store.getSnapshot();
    const code = refreshTarget(room, outNow.current);
    if (code === null) return;
    const started = rateState(room);
    const base = room.currency;
    outNow.current = [...outNow.current, started];
    setOut(outNow.current);
    let reply: Reply;
    try {
      reply = await rateFetcher.refresh(base, code);
    } catch {
      // A refresh that throws, as a network can, failed just as one that gives no rate did.
      reply = null;
    } finally {
      outNow.current = outNow.current.filter((rate) => rate !== started);
      setOut(outNow.current);
    }
    const end = refreshEnded(started, rateState(store.getSnapshot()), reply);
    if (end === null) return;
    if (end.status === 'updated') store.setExchangeRate(base, code, end.reply.rate, end.reply.date);
    if (end.status !== 'failed') setChecked({ at: now(), about: end.about });
    setEnded(end);
  }

  // A new receipt currency needs a new rate to the display currency.
  function changeCurrency(code: CurrencyCode) {
    store.setMeta('currency', code);
    if (snapshot.displayCurrency !== null)
      void showIn(snapshot.displayCurrency, code, rateFetcher.get);
  }

  // A rate typed by hand is dated today in the person's time zone, as the owner chose on #183; no
  // rate has no date.
  function setRate(rate: Rate | null) {
    store.setExchangeRate(
      snapshot.currency,
      snapshot.displayCurrency,
      rate,
      typedRateDate(rate, now(), timeZone),
    );
  }

  return { refresh, changeDisplayCurrency, refreshRate, changeCurrency, setRate } as const;
}
