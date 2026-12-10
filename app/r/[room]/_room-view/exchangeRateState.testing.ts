import { rateSchema } from '@/domain/money/amount';
import { rateDateSchema } from '@/domain/money/rateDate';
import type { RateFetcher, Reply } from './exchangeRateState';

/** A rate the provider gives, and the day it's from, as written; `null` when it gives none. */
type GivenRate = { readonly rate: number; readonly date: string } | null;

/**
 * Exchange rates from no network, in place of the exchange-rate service. `get` answers every pair of
 * currencies with `cached`, and `refresh` with `fresh`. `null` is no rate, as when offline.
 */
export function fakeRateFetcher({
  cached,
  fresh,
}: {
  readonly cached: GivenRate;
  readonly fresh: GivenRate;
}): RateFetcher {
  return {
    get: () => Promise.resolve(decoded(cached)),
    refresh: () => Promise.resolve(decoded(fresh)),
  };
}

/** `given` decoded, as the exchange-rate service gives a rate. */
function decoded(given: GivenRate): Reply {
  return given === null
    ? null
    : { rate: rateSchema.decode(given.rate), date: rateDateSchema.decode(given.date) };
}
