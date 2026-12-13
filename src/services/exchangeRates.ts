import { z } from 'zod';
import { rateSchema } from '../domain/money/amount';
import { type CurrencyCode, currencyCodeSchema } from '../domain/money/currency';
import { rateDateSchema } from '../domain/money/rateDate';

/** The day a rate is from, or `null` when there's none, or it doesn't decode. */
const rateDayOrNoneSchema = rateDateSchema.nullable().catch(null);

/**
 * A rate between two currencies, and when it was fetched, decoded from the record the cache keeps.
 * IndexedDB can't keep a `Temporal` date, so the cache keeps the record `encode` gives.
 */
const exchangeRateSchema = z
  .object({
    base: currencyCodeSchema,
    quote: currencyCodeSchema,
    rate: rateSchema,
    /** The day the provider published the rate, or `null` when it named none. */
    date: rateDayOrNoneSchema,
    /** Epoch ms when the rate was fetched. */
    fetchedAt: z.number(),
  })
  .readonly();

/** A rate between two currencies, decoded. */
export type ExchangeRate = z.output<typeof exchangeRateSchema>;

/** A rate as the cache keeps it: its codes, rate and date as text and numbers. */
export type CachedRate = z.input<typeof exchangeRateSchema>;

/**
 * What the rate provider answers, checked only as far as requestRate reads it: its rates, each a
 * JSON number, and the day they're from, `null` when it doesn't decode. A rate is a number here,
 * since the rate's codec also reads text, such as `'0x10'`, which a provider never sends.
 */
const rateResponseSchema = z.object({
  date: rateDayOrNoneSchema,
  rates: z.record(z.string(), z.number()),
});

const DB_NAME = 'splitsmart-rates';
const STORE = 'rates';
const API = 'https://api.frankfurter.dev/v1/latest';

/** The result of the IndexedDB request `send` makes, or `null` when it fails or `send` throws. */
function resultOrNull<T>(send: () => IDBRequest<T>): Promise<T | null> {
  return new Promise((resolve) => {
    try {
      const request = send();
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

/** Opens the rates' database in `indexedDB`, or gives `null` when there's none or it won't open. */
function openDb(indexedDB: RatePlatform['indexedDB']): Promise<IDBDatabase | null> {
  if (indexedDB === undefined) return Promise.resolve(null);
  return resultOrNull(() => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    return request;
  });
}

async function readCache(indexedDB: RatePlatform['indexedDB'], key: string): Promise<unknown> {
  const db = await openDb(indexedDB);
  if (db === null) return null;
  return resultOrNull(() => db.transaction(STORE).objectStore(STORE).get(key));
}

async function writeCache(
  indexedDB: RatePlatform['indexedDB'],
  key: string,
  value: CachedRate,
): Promise<void> {
  const db = await openDb(indexedDB);
  if (db === null) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

/**
 * Where getExchangeRate keeps rates between visits: IndexedDB, in the browser. It gives back
 * whatever it was given, or anything another version of the app wrote, so a read is checked.
 */
export type RateCache = {
  readonly read: (key: string) => Promise<unknown>;
  readonly write: (key: string, rate: CachedRate) => Promise<void>;
};

/** What getExchangeRate and refreshExchangeRate read and write outside the program. */
export type ExchangeRateDeps = {
  readonly cache: RateCache;
  readonly fetch: (url: string) => Promise<Pick<Response, 'ok' | 'status' | 'json'>>;
};

/**
 * What `rateSources` reads of the browser: its IndexedDB, `undefined` where there's none, and its
 * `fetch`. The composition root passes `window`, which keeps `fetch` bound to it.
 */
export type RatePlatform = {
  readonly indexedDB: Pick<IDBFactory, 'open'> | undefined;
  readonly fetch: (url: string) => Promise<Pick<Response, 'ok' | 'status' | 'json'>>;
};

/** The rates' sources in the browser: a cache in `platform`'s IndexedDB, and its network. */
export function rateSources(platform: RatePlatform): ExchangeRateDeps {
  return {
    cache: {
      read: (key) => readCache(platform.indexedDB, key),
      write: (key, rate) => writeCache(platform.indexedDB, key, rate),
    },
    fetch: (url) => platform.fetch(url),
  };
}

/**
 * Gets a base->quote rate. A cached value younger than `freshForMs` milliseconds is used first; on
 * network failure a stale cached value is returned. Resolves to null when no rate is available
 * (e.g. offline). `now` is the time in epoch ms, and `deps` are where rates are kept and fetched
 * from.
 */
export async function getExchangeRate(
  base: CurrencyCode,
  quote: CurrencyCode,
  now: number,
  deps: ExchangeRateDeps,
  freshForMs: number,
): Promise<ExchangeRate | null> {
  if (base === quote) return sameCurrency(base, now);
  const cached = await readCached(deps.cache, base, quote);
  if (isFresh(cached, now, freshForMs)) return cached;
  try {
    return await fetchAndCache(base, quote, now, deps);
  } catch {
    return cached;
  }
}

/**
 * Gets a base->quote rate from the provider, even when a fresh one is cached, and caches it.
 * Resolves to null when the provider gives none (e.g. offline), so the caller can say the refresh
 * failed and keep the rate it has.
 */
export async function refreshExchangeRate(
  base: CurrencyCode,
  quote: CurrencyCode,
  now: number,
  deps: ExchangeRateDeps,
): Promise<ExchangeRate | null> {
  if (base === quote) return sameCurrency(base, now);
  try {
    return await fetchAndCache(base, quote, now, deps);
  } catch {
    return null;
  }
}

/** The rate from a currency to itself, which needs no provider, and has no day. */
function sameCurrency(code: CurrencyCode, now: number): ExchangeRate {
  return { base: code, quote: code, rate: rateSchema.decode(1), date: null, fetchedAt: now };
}

/** The rate cached from `base` to `quote`, or null when there's none, or it doesn't decode. */
async function readCached(
  cache: RateCache,
  base: CurrencyCode,
  quote: CurrencyCode,
): Promise<ExchangeRate | null> {
  return exchangeRateSchema.safeParse(await cache.read(`${base}:${quote}`)).data ?? null;
}

/** The provider's rate, once it's cached. Throws when the provider gives none or it can't be cached. */
async function fetchAndCache(
  base: CurrencyCode,
  quote: CurrencyCode,
  now: number,
  deps: ExchangeRateDeps,
): Promise<ExchangeRate> {
  const fresh = await requestRate(deps.fetch, base, quote, now);
  await deps.cache.write(`${base}:${quote}`, exchangeRateSchema.encode(fresh));
  return fresh;
}

/** Whether a cached rate is younger than `freshForMs`, so it's used without asking the provider. */
function isFresh(
  cached: ExchangeRate | null,
  now: number,
  freshForMs: number,
): cached is ExchangeRate {
  return cached !== null && now - cached.fetchedAt < freshForMs;
}

/** The provider's rate from `base` to `quote`. Throws when it gives none that's usable. */
async function requestRate(
  fetchRate: ExchangeRateDeps['fetch'],
  base: CurrencyCode,
  quote: CurrencyCode,
  now: number,
): Promise<ExchangeRate> {
  const response = await fetchRate(`${API}?base=${base}&symbols=${quote}`);
  if (!response.ok) {
    throw new Error(
      `The rate provider answered "${String(response.status)}" for "${base}" to "${quote}".`,
    );
  }
  const data = rateResponseSchema.safeParse(await response.json());
  if (!data.success) throw new Error('No rate');
  const given = data.data.rates[quote];
  if (given === undefined) throw new Error('No rate');
  const rate = rateSchema.safeDecode(given);
  if (!rate.success) throw new Error('No rate');
  return { base, quote, rate: rate.data, date: data.data.date, fetchedAt: now };
}
