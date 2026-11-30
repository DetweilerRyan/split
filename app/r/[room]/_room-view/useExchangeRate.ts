import { useEffect, useRef, useState } from 'react';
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
 * What the last refresh the person asked for shows: nothing, a request still out, or how it ended.
 * `checkedAt` is when this device got the rate, in milliseconds since the epoch.
 */
export type RefreshStatus =
  | { readonly status: 'idle' }
  | { readonly status: 'refreshing' }
  | { readonly status: 'failed' }
  | { readonly status: 'updated' | 'unchanged'; readonly checkedAt: number };

/** The part of the room a rate belongs to: the two currencies, and the rate between them. */
type RateState = Pick<RoomSnapshot, 'currency' | 'displayCurrency' | 'rate' | 'rateDate'>;

/** How a refresh ended, with the room's rate it's about, `about`. */
type RefreshOutcome =
  | { readonly status: 'failed'; readonly about: RateState }
  | {
      readonly status: 'updated' | 'unchanged';
      readonly about: RateState;
      readonly checkedAt: number;
    };

/** What the hook keeps between renders about the last refresh. */
type RefreshRecord =
  | { readonly status: 'idle' }
  | { readonly status: 'refreshing' }
  | RefreshOutcome;

const idle = { status: 'idle' } as const;

/** The time now. The one place this module reads the clock. */
function now(): Date {
  return new Date();
}

/** Whether showing the receipt, kept in `base`, in `code` needs a rate between them. */
function converts(base: string, code: string): boolean {
  return code !== '' && code !== base;
}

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

/**
 * What to show of the last refresh. How it ended shows only while the room still has the rate it
 * was about, so any change to the rate, by anyone, clears it.
 */
function refreshStatus(record: RefreshRecord, current: RateState): RefreshStatus {
  switch (record.status) {
    case 'idle':
    case 'refreshing':
      return record;
    case 'failed':
      return sameRateState(record.about, current) ? { status: 'failed' } : idle;
    case 'updated':
    case 'unchanged':
      return sameRateState(record.about, current)
        ? { status: record.status, checkedAt: record.checkedAt }
        : idle;
    default: {
      const unhandled: never = record;
      return unhandled;
    }
  }
}

/**
 * How a refresh asked for at the room's rate `started` ended, now that the room has `current` and
 * the provider gave `result`, at `checkedAt`. An answer that arrives after the room's rate changed
 * is for a rate the room no longer has, so it says nothing.
 */
function refreshEnded(
  started: RateState,
  current: RateState,
  result: Awaited<ReturnType<FetchRate>>,
  checkedAt: number,
): RefreshRecord {
  if (!sameRateState(started, current)) return idle;
  if (result === null) return { status: 'failed', about: started };
  const about = { ...started, rate: result.rate, rateDate: result.date };
  return { status: sameRateState(started, about) ? 'unchanged' : 'updated', about, checkedAt };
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
  const [record, setRecord] = useState<RefreshRecord>(idle);
  const refresh = refreshStatus(record, snapshot);
  // The refresh that's out, or null. Kept in a ref so a second press, even before the next render,
  // sends no second request; aborted when the editor goes, so a late reply changes nothing.
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => pending.current?.abort(), []);

  // Shows the receipt in `code`, at the rate `fetchRate` gets from `base`.
  async function showIn(code: string, base: string, fetchRate: FetchRate) {
    if (!converts(base, code)) {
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

  // Asks the provider again for the rate to the display currency, unless a refresh is already out.
  // The rate shown stays until a new one arrives, and stays if none does, or if the answer is for a
  // rate the room no longer has.
  async function refreshRate() {
    const started = rateState(store.getSnapshot());
    const { currency: base, displayCurrency: code } = started;
    if (pending.current !== null || !converts(base, code)) return;
    const request = new AbortController();
    pending.current = request;
    setRecord({ status: 'refreshing' });
    const result = await rates.refresh(base, code);
    if (request.signal.aborted) return;
    pending.current = null;
    const ended = refreshEnded(started, store.getSnapshot(), result, now().getTime());
    if (ended.status === 'updated') {
      store.setExchangeRate(code, ended.about.rate, ended.about.rateDate);
    }
    setRecord(ended);
  }

  // A new receipt currency needs a new rate to the display currency.
  function changeCurrency(code: string) {
    store.setMeta('currency', code);
    if (snapshot.displayCurrency !== '') void showIn(snapshot.displayCurrency, code, rates.get);
  }

  // A rate typed by hand is dated today.
  function setRate(rate: number) {
    store.setExchangeRate(snapshot.displayCurrency, rate, now().toISOString().slice(0, 10));
  }

  return { refresh, changeDisplayCurrency, refreshRate, changeCurrency, setRate } as const;
}
