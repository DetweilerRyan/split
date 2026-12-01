// The exchange rate's state and rules, apart from React: decoding the provider's reply, telling
// whether a refresh is out or how it ended, and dating a rate typed by hand. useExchangeRate.ts
// holds the hook that uses them.
import { type Rate, rateSchema } from '@/domain/money/amount';
import type { CurrencyCode } from '@/domain/money/currency';
import { type RateDate, rateDateSchema, rateDateText } from '@/domain/money/rateDate';
import type { RoomSnapshot } from '@/domain/receipt/roomSnapshot';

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
export type Reply = { readonly rate: Rate; readonly date: RateDate | null } | null;

/** The provider's reply, decoded through the rate's and the rate date's codecs. */
export function decodeReply(reply: Awaited<ReturnType<FetchRate>>): Reply {
  if (reply === null) return null;
  const rate = rateSchema.safeDecode(reply.rate);
  if (!rate.success) return null;
  const date = rateDateSchema.safeDecode(reply.date);
  return { rate: rate.data, date: date.success ? date.data : null };
}

/** The room's rate, as the snapshot holds it. */
export type RoomRate = Pick<RoomSnapshot, 'currency' | 'displayCurrency' | 'rate' | 'rateDate'>;

/**
 * The room's rate as it's stored, so two can be compared by value: no display currency is `''`, no
 * rate is 0, and the rate date is its text.
 */
export type RateState = {
  readonly currency: string;
  readonly displayCurrency: string;
  readonly rate: number;
  readonly rateDate: string;
};

/**
 * How the last refresh the person asked for ended, and the room's rate it's about, `about`: the
 * rate it started from when it failed, and the rate it left the room with otherwise.
 */
export type RefreshEnd =
  | { readonly status: 'failed' | 'unchanged'; readonly about: RateState }
  | {
      readonly status: 'updated';
      readonly about: RateState;
      /** The rate and day it updated the room's rate to. */
      readonly reply: NonNullable<Reply>;
    };

/** When this device last got a rate from the provider, `at`, and the room's rate then, `about`. */
export type CheckRecord = { readonly at: number; readonly about: RateState };

/** Whether showing the receipt, kept in `base`, in `code` needs a rate between them. */
export function converts(base: string, code: string): boolean {
  return code !== '' && code !== base;
}

export function rateState({ currency, displayCurrency, rate, rateDate }: RoomRate): RateState {
  return {
    currency,
    displayCurrency: displayCurrency ?? '',
    rate: rate ?? 0,
    rateDate: rateDateText(rateDate) ?? '',
  };
}

export function sameRateState(a: RateState, b: RateState): boolean {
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
export function refreshStatus(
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
export function sendsRefresh(started: RateState, out: readonly RateState[]): boolean {
  if (!converts(started.currency, started.displayCurrency)) return false;
  return !out.some((rate) => sameRateState(rate, started));
}

/**
 * How a refresh asked for at the room's rate `started` ended, now that the room has `current` and
 * the provider gave `reply`. Null when the room's rate changed meanwhile: the reply is then for a
 * rate the room no longer has, so it changes nothing.
 */
export function refreshEnded(
  started: RateState,
  current: RateState,
  reply: Reply,
): RefreshEnd | null {
  if (!sameRateState(started, current)) return null;
  if (reply === null) return { status: 'failed', about: started };
  const rateDate = reply.date === null ? '' : rateDateSchema.encode(reply.date);
  const about = { ...started, rate: reply.rate, rateDate };
  return sameRateState(started, about)
    ? { status: 'unchanged', about }
    : { status: 'updated', about, reply };
}

/** Whether showing the receipt, kept in `base`, in `code` needs a rate: a currency, and another. */
export function convertsTo(base: CurrencyCode, code: CurrencyCode | null): code is CurrencyCode {
  return code !== null && code !== base;
}

/**
 * The display currency to refresh the room's rate to, or `null` when there's none to refresh: the
 * receipt isn't shown in another currency, or a refresh of the same rate is already out.
 */
export function refreshTarget(room: RoomRate, out: readonly RateState[]): CurrencyCode | null {
  return convertsTo(room.currency, room.displayCurrency) && sendsRefresh(rateState(room), out)
    ? room.displayCurrency
    : null;
}

/** The day a rate typed at `at` is from, in `timeZone`; no rate has no day. */
export function typedRateDate(rate: Rate | null, at: number, timeZone: string): RateDate | null {
  if (rate === null) return null;
  return Temporal.Instant.fromEpochMilliseconds(at).toZonedDateTimeISO(timeZone).toPlainDate();
}
