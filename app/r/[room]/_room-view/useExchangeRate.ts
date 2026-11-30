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

/**
 * Changing the receipt's currency, the currency it's shown in, and the rate between them. A new
 * display currency's rate comes from `rates`.
 */
export function useExchangeRate(
  store: Pick<ReceiptStore, 'setMeta' | 'setExchangeRate'>,
  snapshot: Pick<RoomSnapshot, 'currency' | 'displayCurrency'>,
  rates: RateService,
  showToast: (message: string) => void,
) {
  // Whether the last refresh the person asked for failed. Any other change to the rate clears it.
  const [refresh, setRefresh] = useState<'ok' | 'failed'>('ok');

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
    setRefresh('ok');
    return showIn(code, snapshot.currency, rates.get);
  }

  // Asks the provider again for the rate to the display currency. The rate shown stays until a new
  // one arrives, and stays if none does.
  async function refreshRate() {
    const { currency: base, displayCurrency: code } = snapshot;
    if (code === '' || code === base) return;
    const result = await rates.refresh(base, code);
    if (result === null) {
      setRefresh('failed');
      return;
    }
    store.setExchangeRate(code, result.rate, result.date);
    setRefresh('ok');
  }

  // A new receipt currency needs a new rate to the display currency.
  function changeCurrency(code: string) {
    setRefresh('ok');
    store.setMeta('currency', code);
    if (snapshot.displayCurrency !== '') void showIn(snapshot.displayCurrency, code, rates.get);
  }

  // A rate typed by hand is dated today.
  function setRate(rate: number) {
    setRefresh('ok');
    store.setExchangeRate(snapshot.displayCurrency, rate, new Date().toISOString().slice(0, 10));
  }

  return { refresh, changeDisplayCurrency, refreshRate, changeCurrency, setRate } as const;
}
