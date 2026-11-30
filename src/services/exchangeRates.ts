import { z } from 'zod';
import { normalizeCurrency } from '../domain/money/currency';

/** A rate as it's cached in IndexedDB, which gives back whatever it was given. */
const exchangeRateSchema = z
  .object({
    base: z.string(),
    quote: z.string(),
    rate: z.number(),
    /** Publication date of the rate (YYYY-MM-DD) as reported by the provider. */
    date: z.string(),
    /** Epoch ms when the rate was fetched. */
    fetchedAt: z.number(),
  })
  .readonly();
export type ExchangeRate = z.infer<typeof exchangeRateSchema>;

/** What the rate provider answers, checked only as far as getExchangeRate reads it. */
const rateResponseSchema = z.object({
  date: z.string().catch(''),
  rates: z.record(z.string(), z.unknown()).optional(),
});

const DB_NAME = 'splitsmart-rates';
const STORE = 'rates';
export const RATE_TTL_MS = 12 * 60 * 60 * 1000;
const API = 'https://api.frankfurter.dev/v1/latest';

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const request = indexedDB.open(DB_NAME, 1);
      request.onupgradeneeded = () => request.result.createObjectStore(STORE);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function readCache(key: string): Promise<ExchangeRate | null> {
  const db = await openDb();
  if (db === null) return null;
  return new Promise((resolve) => {
    try {
      const request = db.transaction(STORE).objectStore(STORE).get(key);
      request.onsuccess = () => resolve(exchangeRateSchema.safeParse(request.result).data ?? null);
      request.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function writeCache(key: string, value: ExchangeRate): Promise<void> {
  const db = await openDb();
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

/** Where getExchangeRate keeps rates between visits: IndexedDB, in the browser. */
export type RateCache = {
  readonly read: (key: string) => Promise<ExchangeRate | null>;
  readonly write: (key: string, rate: ExchangeRate) => Promise<void>;
};

/** What getExchangeRate reads and writes outside the program. */
export type RateSources = {
  readonly cache: RateCache;
  readonly fetch: (url: string) => Promise<Pick<Response, 'ok' | 'status' | 'json'>>;
};

// fetch is wrapped, since a browser refuses it when it's called as another object's method.
const browserSources: RateSources = {
  cache: { read: readCache, write: writeCache },
  fetch: (url) => fetch(url),
};

/** When a rate is asked for: `now` in epoch ms, which defaults to the current time. */
type RateOptions = { readonly now?: number };

/**
 * Gets a base->quote rate. Fresh cached values are used first; on network failure a stale
 * cached value is returned. Resolves to null when no rate is available (e.g. offline).
 */
export async function getExchangeRate(
  baseCode: string,
  quoteCode: string,
  { now = Temporal.Now.instant().epochMilliseconds }: RateOptions = {},
  sources: RateSources = browserSources,
): Promise<ExchangeRate | null> {
  const base = normalizeCurrency(baseCode);
  const quote = normalizeCurrency(quoteCode);
  if (base === quote) return sameCurrency(base, now);
  const cached = await sources.cache.read(`${base}:${quote}`);
  if (isFresh(cached, now)) return cached;
  try {
    return await fetchAndCache(base, quote, now, sources);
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
  baseCode: string,
  quoteCode: string,
  { now = Temporal.Now.instant().epochMilliseconds }: RateOptions = {},
  sources: RateSources = browserSources,
): Promise<ExchangeRate | null> {
  const base = normalizeCurrency(baseCode);
  const quote = normalizeCurrency(quoteCode);
  if (base === quote) return sameCurrency(base, now);
  try {
    return await fetchAndCache(base, quote, now, sources);
  } catch {
    return null;
  }
}

/** The rate from a currency to itself, which needs no provider. */
function sameCurrency(code: string, now: number): ExchangeRate {
  return { base: code, quote: code, rate: 1, date: '', fetchedAt: now };
}

/** The provider's rate, once it's cached. Throws when the provider gives none or it can't be cached. */
async function fetchAndCache(
  base: string,
  quote: string,
  now: number,
  sources: RateSources,
): Promise<ExchangeRate> {
  const fresh = await requestRate(sources.fetch, base, quote, now);
  await sources.cache.write(`${base}:${quote}`, fresh);
  return fresh;
}

/** Whether a cached rate is younger than RATE_TTL_MS, so it's used without asking the provider. */
function isFresh(cached: ExchangeRate | null, now: number): cached is ExchangeRate {
  return cached !== null && now - cached.fetchedAt < RATE_TTL_MS;
}

/** The provider's rate from `base` to `quote`. Throws when it gives none that's usable. */
async function requestRate(
  fetchRate: RateSources['fetch'],
  base: string,
  quote: string,
  now: number,
): Promise<ExchangeRate> {
  const response = await fetchRate(`${API}?base=${base}&symbols=${quote}`);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const data = rateResponseSchema.parse(await response.json());
  const rate = data.rates?.[quote];
  if (typeof rate !== 'number' || !Number.isFinite(rate) || rate <= 0) throw new Error('No rate');
  return { base, quote, rate, date: data.date, fetchedAt: now };
}
