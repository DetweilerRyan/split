import { useRef, useState } from 'react';
import { type Rate, rateSchema } from '@/domain/money/amount';
import type { CurrencyCode } from '@/domain/money/currency';
import { type RateDate, rateDateSchema, rateDateText } from '@/domain/money/rateDate';
import type { RoomSnapshot } from '@/domain/receipt/roomSnapshot';
import type { ReceiptStore } from '@/sync/receiptStore';

/** Gets the rate from `base` to `quote`, or null when none is available. */
export type FetchRate = (
  base: CurrencyCode,
  quote: CurrencyCode,
) => Promise<{ readonly rate: number; readonly date: string } | null>;

/** Where rates come from. */
export type RateService = {
  /** Gets a rate, from the cache while it's fresh, as `getExchangeRate` does. */
  readonly get: FetchRate;
  /** Gets a rate from the provider even when one is cached, or null when it can't. */
  readonly refresh: FetchRate;
};

/** The time now, in milliseconds since the epoch. */
export type Clock = () => number;

/**
 * What the drawer shows of refreshing: the last refresh the person asked for, still out or how it
 * ended, and when this device last got the rate the room has, in milliseconds since the epoch, or
 * null. The checked time lasts through later refreshes, and goes when the room's rate changes.
 */
export type RefreshStatus = {
  readonly status: 'idle' | 'refreshing' | 'failed' | 'updated' | 'unchanged';
  readonly checkedAt: number | null;
};

/**
 * A rate the provider gave, decoded, and the day it's from, or `null` for the day when that didn't
 * decode. `null` when it gave none, or none above 0.
 */
type Reply = { readonly rate: Rate; readonly date: RateDate | null } | null;

/** The provider's reply, decoded through the rate's and the rate date's codecs. */
function decodeReply(reply: Awaited<ReturnType<FetchRate>>): Reply {
  if (reply === null) return null;
  const rate = rateSchema.safeDecode(reply.rate);
  if (!rate.success) return null;
  const date = rateDateSchema.safeDecode(reply.date);
  return { rate: rate.data, date: date.success ? date.data : null };
}

/** The room's rate, as the snapshot holds it. */
type RoomRate = Pick<RoomSnapshot, 'currency' | 'displayCurrency' | 'rate' | 'rateDate'>;

/**
 * The room's rate as it's stored, so two can be compared by value: no display currency is `''`, no
 * rate is 0, and the rate date is its text.
 */
type RateState = {
  readonly currency: string;
  readonly displayCurrency: string;
  readonly rate: number;
  readonly rateDate: string;
};

/**
 * How the last refresh the person asked for ended, and the room's rate it's about, `about`: the
 * rate it started from when it failed, and the rate it left the room with otherwise.
 */
type RefreshEnd =
  | { readonly status: 'failed' | 'unchanged'; readonly about: RateState }
  | {
      readonly status: 'updated';
      readonly about: RateState;
      /** The rate and day it updated the room's rate to. */
      readonly reply: NonNullable<Reply>;
    };

/** When this device last got a rate from the provider, `at`, and the room's rate then, `about`. */
type CheckRecord = { readonly at: number; readonly about: RateState };

/** Whether showing the receipt, kept in `base`, in `code` needs a rate between them. */
function converts(base: string, code: string): boolean {
  return code !== '' && code !== base;
}

function rateState({ currency, displayCurrency, rate, rateDate }: RoomRate): RateState {
  return {
    currency,
    displayCurrency: displayCurrency ?? '',
    rate: rate ?? 0,
    rateDate: rateDateText(rateDate) ?? '',
  };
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
 * What to show of refreshing while the room has `current` and refreshes are out for the rates in
 * `out`. A refresh shows as out only while one is out for the rate the room has now. How the last
 * one ended, and the checked time, each show only while the room still has the rate they're about,
 * so any change to the rate, by anyone, clears them.
 */
function refreshStatus(
  ended: RefreshEnd | null,
  checked: CheckRecord | null,
  out: readonly RateState[],
  current: RateState,
): RefreshStatus {
  const checkedAt = checked !== null && sameRateState(checked.about, current) ? checked.at : null;
  if (out.some((rate) => sameRateState(rate, current))) return { status: 'refreshing', checkedAt };
  const status = ended !== null && sameRateState(ended.about, current) ? ended.status : 'idle';
  return { status, checkedAt };
}

/**
 * Whether to send a refresh of the room's rate `started`, while refreshes are out for the rates in
 * `out`: only when the rate converts, and isn't already being refreshed.
 */
function sendsRefresh(started: RateState, out: readonly RateState[]): boolean {
  if (!converts(started.currency, started.displayCurrency)) return false;
  return !out.some((rate) => sameRateState(rate, started));
}

/**
 * How a refresh asked for at the room's rate `started` ended, now that the room has `current` and
 * the provider gave `reply`. Null when the room's rate changed meanwhile: the reply is then for a
 * rate the room no longer has, so it changes nothing.
 */
function refreshEnded(started: RateState, current: RateState, reply: Reply): RefreshEnd | null {
  if (!sameRateState(started, current)) return null;
  if (reply === null) return { status: 'failed', about: started };
  const rateDate = reply.date === null ? '' : rateDateSchema.encode(reply.date);
  const about = { ...started, rate: reply.rate, rateDate };
  return sameRateState(started, about)
    ? { status: 'unchanged', about }
    : { status: 'updated', about, reply };
}

/** Whether showing the receipt, kept in `base`, in `code` needs a rate: a currency, and another. */
function convertsTo(base: CurrencyCode, code: CurrencyCode | null): code is CurrencyCode {
  return code !== null && code !== base;
}

/**
 * The display currency to refresh the room's rate to, or `null` when there's none to refresh: the
 * receipt isn't shown in another currency, or a refresh of the same rate is already out.
 */
function refreshTarget(room: RoomRate, out: readonly RateState[]): CurrencyCode | null {
  return convertsTo(room.currency, room.displayCurrency) && sendsRefresh(rateState(room), out)
    ? room.displayCurrency
    : null;
}

/** The day a rate typed at `at` is from, in `timeZone`; no rate has no day. */
function typedRateDate(rate: Rate | null, at: number, timeZone: string): RateDate | null {
  if (rate === null) return null;
  return Temporal.Instant.fromEpochMilliseconds(at).toZonedDateTimeISO(timeZone).toPlainDate();
}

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
