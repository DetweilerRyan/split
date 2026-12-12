import { describe, expect, it, vi } from 'vitest';
import { rateSchema } from '../domain/money/amount';
import { currencyCodeSchema } from '../domain/money/currency';
import { rateDateSchema } from '../domain/money/rateDate';
import {
  type CachedRate,
  type ExchangeRate,
  type ExchangeRateDeps,
  getExchangeRate,
  rateSources,
  refreshExchangeRate,
} from './exchangeRates';

const eur = currencyCodeSchema.decode('EUR');
const usd = currencyCodeSchema.decode('USD');
const jpy = currencyCodeSchema.decode('JPY');

const NOW = Temporal.Instant.from('2026-11-25T12:00Z').epochMilliseconds;

/** How long a cached rate is used without asking the provider again, as the tests set it. */
const RATE_TTL_MS = 12 * 60 * 60 * 1000;

/** A rate as the cache keeps it, in its stored form. */
const cachedRate: CachedRate = {
  base: 'EUR',
  quote: 'USD',
  rate: 1.05,
  date: '2026-11-24',
  fetchedAt: NOW - 60_000,
};

/** That rate, decoded, as getExchangeRate gives it. */
const cachedRateRead: ExchangeRate = {
  base: eur,
  quote: usd,
  rate: rateSchema.decode(1.05),
  date: rateDateSchema.decode('2026-11-24'),
  fetchedAt: NOW - 60_000,
};

/** The rate provider's answer to a request for EUR to USD. */
const providerAnswer = { amount: 1, base: 'EUR', date: '2026-11-25', rates: { USD: 1.1 } };

/** The provider's rate, decoded, as getExchangeRate gives it. */
const fetchedRate: ExchangeRate = {
  base: eur,
  quote: usd,
  rate: rateSchema.decode(1.1),
  date: rateDateSchema.decode('2026-11-25'),
  fetchedAt: NOW,
};

/** The provider's rate as the cache keeps it: its date as text, since IndexedDB can't keep a Temporal date. */
const fetchedRateStored: CachedRate = {
  base: 'EUR',
  quote: 'USD',
  rate: 1.1,
  date: '2026-11-25',
  fetchedAt: NOW,
};

type Answer =
  | { readonly kind: 'json'; readonly body: unknown; readonly status?: number }
  | { readonly kind: 'offline' };

/** A cache that keeps what it's given in memory, as IndexedDB keeps it between visits. */
function fakeCache(entries: Readonly<Record<string, unknown>> = {}) {
  const stored = new Map(Object.entries(entries));
  return {
    stored,
    read: vi.fn((key: string) => Promise.resolve(stored.get(key))),
    write: vi.fn((key: string, rate: CachedRate) => {
      stored.set(key, rate);
      return Promise.resolve();
    }),
  };
}

/** A network that gives every request the same answer, or fails as it does offline. */
function fakeFetch(answer: Answer) {
  return vi.fn((_url: string) => {
    if (answer.kind === 'offline') return Promise.reject(new TypeError('Failed to fetch'));
    const status = answer.status ?? 200;
    const body: unknown = answer.body;
    return Promise.resolve({
      ok: status >= 200 && status < 300,
      status,
      json: () => Promise.resolve(body),
    });
  });
}

function sources(
  answer: Answer,
  entries: Readonly<Record<string, unknown>> = {},
): ExchangeRateDeps & {
  readonly cache: ReturnType<typeof fakeCache>;
  readonly fetch: ReturnType<typeof fakeFetch>;
} {
  return { cache: fakeCache(entries), fetch: fakeFetch(answer) };
}

const online: Answer = { kind: 'json', body: providerAnswer };
const offline: Answer = { kind: 'offline' };

describe('getExchangeRate', () => {
  describe('between a currency and itself', () => {
    it('is 1, with no day, asking neither the cache nor the network', async () => {
      const fakes = sources(online);
      await expect(getExchangeRate(jpy, jpy, NOW, fakes, RATE_TTL_MS)).resolves.toStrictEqual({
        base: jpy,
        quote: jpy,
        rate: 1,
        date: null,
        fetchedAt: NOW,
      });
      expect(fakes.cache.read).not.toHaveBeenCalled();
      expect(fakes.fetch).not.toHaveBeenCalled();
    });
  });

  describe('with a fresh rate in the cache', () => {
    it('gives the cached rate, decoded, without asking the network', async () => {
      const fakes = sources(online, { 'EUR:USD': cachedRate });
      await expect(getExchangeRate(eur, usd, NOW, fakes, RATE_TTL_MS)).resolves.toStrictEqual(
        cachedRateRead,
      );
      expect(fakes.fetch).not.toHaveBeenCalled();
    });

    it('still counts a rate as fresh a moment before it’s 12 hours old', async () => {
      const fakes = sources(online, {
        'EUR:USD': { ...cachedRate, fetchedAt: NOW - RATE_TTL_MS + 1 },
      });
      await getExchangeRate(eur, usd, NOW, fakes, RATE_TTL_MS);
      expect(fakes.fetch).not.toHaveBeenCalled();
    });

    it('counts a rate as fresh only for as long as it’s told', async () => {
      // The cached rate is a minute old, so it's stale when a minute is all it's fresh for.
      const fakes = sources(online, { 'EUR:USD': cachedRate });
      await expect(getExchangeRate(eur, usd, NOW, fakes, 60_000)).resolves.toStrictEqual(
        fetchedRate,
      );
    });

    it.each([
      ['no date, as an older version cached it', ''],
      ['a date that isn’t a day', '2026-02-30'],
    ])('gives the cached rate with no day when it has %s', async (_case, date) => {
      const fakes = sources(online, { 'EUR:USD': { ...cachedRate, date } });
      await expect(getExchangeRate(eur, usd, NOW, fakes, RATE_TTL_MS)).resolves.toStrictEqual({
        ...cachedRateRead,
        date: null,
      });
      expect(fakes.fetch).not.toHaveBeenCalled();
    });

    it.each([
      ['nothing', undefined],
      ['a record that isn’t a rate', { rate: 'soon' }],
      ['a rate of zero', { ...cachedRate, rate: 0 }],
      ['a currency that isn’t one', { ...cachedRate, quote: 'dollars' }],
    ])('asks the network when the cache holds %s', async (_case, record) => {
      const fakes = sources(online, { 'EUR:USD': record });
      await expect(getExchangeRate(eur, usd, NOW, fakes, RATE_TTL_MS)).resolves.toStrictEqual(
        fetchedRate,
      );
      expect(fakes.fetch).toHaveBeenCalledOnce();
    });
  });

  describe('fetching a rate', () => {
    it('asks the provider for the quote against the base', async () => {
      const fakes = sources(online);
      await getExchangeRate(eur, usd, NOW, fakes, RATE_TTL_MS);
      expect(fakes.fetch).toHaveBeenCalledExactlyOnceWith(
        'https://api.frankfurter.dev/v1/latest?base=EUR&symbols=USD',
      );
    });

    it('gives the provider’s rate and date, decoded, and caches them as text and numbers', async () => {
      const fakes = sources(online);
      await expect(getExchangeRate(eur, usd, NOW, fakes, RATE_TTL_MS)).resolves.toStrictEqual(
        fetchedRate,
      );
      expect(fakes.cache.write).toHaveBeenCalledExactlyOnceWith('EUR:USD', fetchedRateStored);
    });

    it('replaces a rate that is 12 hours old', async () => {
      const fakes = sources(online, {
        'EUR:USD': { ...cachedRate, fetchedAt: NOW - RATE_TTL_MS },
      });
      await expect(getExchangeRate(eur, usd, NOW, fakes, RATE_TTL_MS)).resolves.toStrictEqual(
        fetchedRate,
      );
      expect(fakes.cache.stored.get('EUR:USD')).toStrictEqual(fetchedRateStored);
    });

    it.each([
      ['names none', { rates: { USD: 1.1 } }],
      ['gives one that isn’t a day', { date: '2026-02-30', rates: { USD: 1.1 } }],
      ['gives one that isn’t text', { date: 20261125, rates: { USD: 1.1 } }],
    ])('gives the rate no day, and caches none, when the provider %s', async (_case, body) => {
      const fakes = sources({ kind: 'json', body });
      await expect(getExchangeRate(eur, usd, NOW, fakes, RATE_TTL_MS)).resolves.toStrictEqual({
        ...fetchedRate,
        date: null,
      });
      expect(fakes.cache.stored.get('EUR:USD')).toStrictEqual({ ...fetchedRateStored, date: null });
    });
  });

  describe('when the network fails or gives no usable rate', () => {
    const stale: CachedRate = { ...cachedRate, fetchedAt: NOW - 2 * RATE_TTL_MS };
    const staleRead: ExchangeRate = { ...cachedRateRead, fetchedAt: NOW - 2 * RATE_TTL_MS };

    it('falls back on a stale cached rate when offline', async () => {
      const fakes = sources(offline, { 'EUR:USD': stale });
      await expect(getExchangeRate(eur, usd, NOW, fakes, RATE_TTL_MS)).resolves.toStrictEqual(
        staleRead,
      );
    });

    it('gives no rate when offline with nothing cached', async () => {
      await expect(getExchangeRate(eur, usd, NOW, sources(offline), RATE_TTL_MS)).resolves.toBe(
        null,
      );
    });

    it('gives no rate when offline with a cached record that isn’t a rate', async () => {
      const fakes = sources(offline, { 'EUR:USD': { ...stale, rate: -1 } });
      await expect(getExchangeRate(eur, usd, NOW, fakes, RATE_TTL_MS)).resolves.toBe(null);
    });

    it('falls back on the cached rate when the provider answers with an error, whatever its body', async () => {
      const fakes = sources(
        { kind: 'json', body: providerAnswer, status: 503 },
        { 'EUR:USD': stale },
      );
      await expect(getExchangeRate(eur, usd, NOW, fakes, RATE_TTL_MS)).resolves.toStrictEqual(
        staleRead,
      );
      expect(fakes.cache.write).not.toHaveBeenCalled();
    });

    it('falls back on the cached rate when the provider’s answer isn’t one it can read', async () => {
      const fakes = sources({ kind: 'json', body: 'Service unavailable' }, { 'EUR:USD': stale });
      await expect(getExchangeRate(eur, usd, NOW, fakes, RATE_TTL_MS)).resolves.toStrictEqual(
        staleRead,
      );
    });

    it('falls back on the cached rate when it can’t cache the new one', async () => {
      const fakes = sources(online, { 'EUR:USD': stale });
      fakes.cache.write.mockRejectedValueOnce(new Error('QuotaExceededError'));
      await expect(getExchangeRate(eur, usd, NOW, fakes, RATE_TTL_MS)).resolves.toStrictEqual(
        staleRead,
      );
    });

    it.each([
      ['no rates at all', { date: '2026-11-25' }],
      ['no rate for the quote', { date: '2026-11-25', rates: { GBP: 0.85 } }],
      ['a rate that isn’t a number', { date: '2026-11-25', rates: { USD: '1,1' } }],
      // The rate's codec reads numeric text, but a provider gives a JSON number (#183).
      ['a rate as numeric text', { date: '2026-11-25', rates: { USD: '1.1' } }],
      ['a rate as hexadecimal text', { date: '2026-11-25', rates: { USD: '0x10' } }],
      ['a rate of zero', { date: '2026-11-25', rates: { USD: 0 } }],
      ['a negative rate', { date: '2026-11-25', rates: { USD: -1.1 } }],
      ['an infinite rate', { date: '2026-11-25', rates: { USD: Infinity } }],
      ['a rate that isn’t a number at all', { date: '2026-11-25', rates: { USD: NaN } }],
    ])('caches nothing and gives no rate when the provider gives %s', async (_case, body) => {
      const fakes = sources({ kind: 'json', body });
      await expect(getExchangeRate(eur, usd, NOW, fakes, RATE_TTL_MS)).resolves.toBe(null);
      expect(fakes.cache.write).not.toHaveBeenCalled();
    });
  });
});

describe('refreshExchangeRate', () => {
  it('asks the network, and caches its rate, even with a fresh rate in the cache', async () => {
    const fakes = sources(online, { 'EUR:USD': cachedRate });
    await expect(refreshExchangeRate(eur, usd, NOW, fakes)).resolves.toStrictEqual(fetchedRate);
    expect(fakes.cache.write).toHaveBeenCalledExactlyOnceWith('EUR:USD', fetchedRateStored);
  });

  it('is 1, with no day, between a currency and itself, asking neither the cache nor the network', async () => {
    const fakes = sources(online);
    await expect(refreshExchangeRate(jpy, jpy, NOW, fakes)).resolves.toStrictEqual({
      base: jpy,
      quote: jpy,
      rate: 1,
      date: null,
      fetchedAt: NOW,
    });
    expect(fakes.cache.read).not.toHaveBeenCalled();
    expect(fakes.fetch).not.toHaveBeenCalled();
  });

  it('gives no rate when offline, even with one in the cache, so the caller can say it failed', async () => {
    const fakes = sources(offline, { 'EUR:USD': cachedRate });
    await expect(refreshExchangeRate(eur, usd, NOW, fakes)).resolves.toBeNull();
  });
});

describe('rateSources', () => {
  it("asks the platform's network for each rate", async () => {
    const fetch = fakeFetch(online);
    const response = await rateSources({ indexedDB: undefined, fetch }).fetch('https://rates');
    expect(fetch).toHaveBeenCalledExactlyOnceWith('https://rates');
    await expect(response.json()).resolves.toStrictEqual(providerAnswer);
  });

  it('caches nothing, and reads nothing, where the platform has no IndexedDB', async () => {
    const { cache } = rateSources({ indexedDB: undefined, fetch: fakeFetch(online) });
    await cache.write('EUR:USD', cachedRate);
    await expect(cache.read('EUR:USD')).resolves.toBeNull();
  });

  // The names are kept on devices: under others, a rate an earlier visit cached would be lost, and
  // an offline visit would have none to fall back on.
  it('reads a rate an earlier visit kept in the splitsmart-rates database’s rates store', async () => {
    /** A request that succeeds with `result` once its caller has set its handler. */
    function succeeding(result: unknown) {
      const request: { result: unknown; onsuccess?: () => void } = { result };
      queueMicrotask(() => request.onsuccess?.());
      return request;
    }
    /** A database whose stores hold `stores`; opening a store it lacks throws, as IndexedDB does. */
    function database(stores: Readonly<Record<string, Readonly<Record<string, unknown>>>>) {
      return {
        transaction: (name: string) => {
          const store = stores[name];
          if (store === undefined) {
            throw new DOMException(`No object store named ${name}.`, 'NotFoundError');
          }
          return { objectStore: () => ({ get: (key: string) => succeeding(store[key]) }) };
        },
      };
    }
    // An earlier visit's database, at version 1; any other name or version opens an empty one.
    const indexedDB = {
      open: (name: string, version?: number) =>
        succeeding(
          database(
            name === 'splitsmart-rates' && version === 1
              ? { rates: { 'EUR:USD': cachedRate } }
              : {},
          ),
        ) as unknown as IDBOpenDBRequest,
    };

    const { cache } = rateSources({ indexedDB, fetch: fakeFetch(online) });

    await expect(cache.read('EUR:USD')).resolves.toStrictEqual(cachedRate);
  });

  it('reads nothing when IndexedDB refuses to open, as a private window can', async () => {
    const indexedDB = {
      open: () => {
        throw new DOMException('The operation is insecure.', 'SecurityError');
      },
    };
    const { cache } = rateSources({ indexedDB, fetch: fakeFetch(online) });
    await cache.write('EUR:USD', cachedRate);
    await expect(cache.read('EUR:USD')).resolves.toBeNull();
  });
});
