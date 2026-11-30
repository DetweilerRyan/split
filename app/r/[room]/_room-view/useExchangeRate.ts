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
  /** Gets a rate from the provider even when one is cached, as `refreshExchangeRate` does. */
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

  // Asks the provider again for the rate to the display currency.
  function refreshRate() {
    return showIn(snapshot.displayCurrency, snapshot.currency, rates.refresh);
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

  return { changeDisplayCurrency, refreshRate, changeCurrency, setRate } as const;
}
