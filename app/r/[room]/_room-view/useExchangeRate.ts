import { useState } from 'react';
import type { RoomSnapshot } from '@/domain/receipt/roomSnapshot';
import type { ReceiptStore } from '@/sync/useReceiptStore';

/** Gets the rate from `base` to `quote`, or null when none is available. */
export type FetchRate = (
  base: string,
  quote: string,
) => Promise<{ readonly rate: number; readonly date: string } | null>;

/** Where rates come from. */
export type RateService = {
  /** Gets a rate, from the cache while it's fresh, as `getExchangeRate` does. */
  readonly get: FetchRate;
  /** Gets a rate from the provider even when one is cached, or null when it can't. */
  readonly refresh: FetchRate;
};

/** Whether the last refresh the person asked for failed, for the rate the room still has. */
export type RefreshStatus = 'ok' | 'failed';

/** The part of the room a rate belongs to: the two currencies, and the rate between them. */
type RateState = Pick<RoomSnapshot, 'currency' | 'displayCurrency' | 'rate' | 'rateDate'>;

function rateState({ currency, displayCurrency, rate, rateDate }: RateState): RateState {
  return { currency, displayCurrency, rate, rateDate };
}

function sameRateState(a: RateState, b: RateState): boolean {
  return (
    a.currency === b.currency &&
    a.displayCurrency === b.displayCurrency &&
    a.rate === b.rate &&
    a.rateDate === b.rateDate
  );
}

/** Failed while the room still has the rate a refresh failed for, `failedFor`; ok otherwise. */
function refreshStatus(failedFor: RateState | null, current: RateState): RefreshStatus {
  return failedFor !== null && sameRateState(failedFor, current) ? 'failed' : 'ok';
}

/**
 * Changing the receipt's currency, the currency it's shown in, and the rate between them. A new
 * display currency's rate comes from `rates`.
 */
export function useExchangeRate(
  store: Pick<ReceiptStore, 'getSnapshot' | 'setMeta' | 'setExchangeRate'>,
  snapshot: RateState,
  rates: RateService,
  showToast: (message: string) => void,
) {
  // The room's rate when the last refresh the person asked for failed, or null. The refresh counts
  // as failed only while the room still has that rate, so any change to it, by anyone, clears it.
  const [failedFor, setFailedFor] = useState<RateState | null>(null);
  const refresh = refreshStatus(failedFor, snapshot);

  // Shows the receipt in `code`, at the rate `fetchRate` gets from `base`.
  async function showIn(code: string, base: string, fetchRate: FetchRate) {
    if (code === '' || code === base) {
      store.setExchangeRate('', 0, '');
      return;
    }
    store.setExchangeRate(code, 0, '');
    const result = await fetchRate(base, code);
    if (result !== null) store.setExchangeRate(code, result.rate, result.date);
    else showToast('Exchange rate unavailable offline; showing receipt currency only.');
  }

  function changeDisplayCurrency(code: string) {
    return showIn(code, snapshot.currency, rates.get);
  }

  // Asks the provider again for the rate to the display currency. The rate shown stays until a new
  // one arrives, and stays if none does. An answer that arrives after the room's rate changed is
  // ignored: it's for a rate the room no longer has.
  async function refreshRate() {
    const started = rateState(store.getSnapshot());
    const { currency: base, displayCurrency: code } = started;
    if (code === '' || code === base) return;
    const result = await rates.refresh(base, code);
    if (!sameRateState(started, store.getSnapshot())) return;
    if (result === null) {
      setFailedFor(started);
      return;
    }
    // A new rate clears the failure, but one equal to the rate the room has wouldn't on its own.
    setFailedFor(null);
    store.setExchangeRate(code, result.rate, result.date);
  }

  // A new receipt currency needs a new rate to the display currency.
  function changeCurrency(code: string) {
    store.setMeta('currency', code);
    if (snapshot.displayCurrency !== '') void showIn(snapshot.displayCurrency, code, rates.get);
  }

  // A rate typed by hand is dated today.
  function setRate(rate: number) {
    store.setExchangeRate(snapshot.displayCurrency, rate, new Date().toISOString().slice(0, 10));
  }

  return { refresh, changeDisplayCurrency, refreshRate, changeCurrency, setRate } as const;
}
