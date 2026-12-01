import { useRef, useState } from 'react';
import type { CurrencyCode } from '@/domain/money/currency';
import type { Rate } from '@/domain/money/amount';
import type { ReceiptStore } from '@/sync/receiptStore';
import {
  type CheckRecord,
  type Clock,
  type FetchRate,
  type RateService,
  type RateState,
  type RefreshEnd,
  type RoomRate,
  convertsTo,
  decodeReply,
  rateState,
  refreshEnded,
  refreshStatus,
  refreshTarget,
  type Reply,
  typedRateDate,
} from './exchangeRateState';

/**
 * Changing the receipt's currency, the currency it's shown in, and the rate between them. A new
 * display currency's rate comes from `rates`, and `now` tells the time.
 */
export function useExchangeRate(
  store: Pick<ReceiptStore, 'getSnapshot' | 'setMeta' | 'setExchangeRate'>,
  snapshot: RoomRate,
  rates: RateService,
  now: Clock,
  showToast: (message: string) => void,
  /** The person's time zone, which dates a rate they type; the browser's, unless a test gives one. */
  timeZone: () => string = () => Temporal.Now.timeZoneId(),
) {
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
      store.setExchangeRate(null, null, null);
      return;
    }
    store.setExchangeRate(code, null, null);
    const result = decodeReply(await fetchRate(base, code));
    if (result !== null) store.setExchangeRate(code, result.rate, result.date);
    else showToast('Exchange rate unavailable offline; showing receipt currency only.');
  }

  function changeDisplayCurrency(code: CurrencyCode | null) {
    return showIn(code, snapshot.currency, rates.get);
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
      reply = decodeReply(await rates.refresh(base, code));
    } catch {
      // A refresh that throws, as a network can, failed just as one that gives no rate did.
      reply = null;
    } finally {
      outNow.current = outNow.current.filter((rate) => rate !== started);
      setOut(outNow.current);
    }
    const end = refreshEnded(started, rateState(store.getSnapshot()), reply);
    if (end === null) return;
    if (end.status === 'updated') store.setExchangeRate(code, end.reply.rate, end.reply.date);
    if (end.status !== 'failed') setChecked({ at: now(), about: end.about });
    setEnded(end);
  }

  // A new receipt currency needs a new rate to the display currency.
  function changeCurrency(code: CurrencyCode) {
    store.setMeta('currency', code);
    if (snapshot.displayCurrency !== null) void showIn(snapshot.displayCurrency, code, rates.get);
  }

  // A rate typed by hand is dated today in the person's time zone, as the owner chose on #183; no
  // rate has no date.
  function setRate(rate: Rate | null) {
    store.setExchangeRate(snapshot.displayCurrency, rate, typedRateDate(rate, now(), timeZone()));
  }

  return { refresh, changeDisplayCurrency, refreshRate, changeCurrency, setRate } as const;
}
