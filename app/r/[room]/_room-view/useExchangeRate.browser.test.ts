import { describe, expect, it, vi } from 'vitest';
import { renderHook } from 'vitest-browser-react';
import * as Y from 'yjs';
import { rateSchema } from '@/domain/money/amount';
import { currencyCodeSchema } from '@/domain/money/currency';
import { rateDateSchema, rateDateText } from '@/domain/money/rateDate';
import { ReceiptStore } from '@/sync/receiptStore';
import { useReceiptStore } from '@/sync/useReceiptStore';
import type { FetchRate, RateService, RefreshStatus } from './exchangeRateState';
import { useExchangeRate } from './useExchangeRate';

// 12:00 UTC on 24 November 2026, when the hook first renders.
const openedAt = Temporal.Instant.from('2026-11-24T12:00Z').epochMilliseconds;
// 14:05 UTC on 30 November 2026, when a refresh's answer arrives.
const answeredAt = Temporal.Instant.from('2026-11-30T14:05Z').epochMilliseconds;

const idle: RefreshStatus = { status: 'idle', checkedAt: null };
const failed: RefreshStatus = { status: 'failed', checkedAt: null };

const eur = currencyCodeSchema.decode('EUR');
const usd = currencyCodeSchema.decode('USD');
const gbp = currencyCodeSchema.decode('GBP');

/** A display currency, a rate to it and the rate's day, decoded as the store takes them. */
function exchangeRate(code: string, rate: number, date: string) {
  return [
    currencyCodeSchema.decode(code),
    rateSchema.decode(rate),
    rateDateSchema.decode(date),
  ] as const;
}

function fetchesRate(rate: number, date: string) {
  return vi.fn<FetchRate>(() => Promise.resolve({ rate, date }));
}

/** Rates that `get` gives; `refresh` gives none. */
function getsOnly(get: FetchRate): RateService {
  return { get, refresh: vi.fn<FetchRate>(() => Promise.resolve(null)) };
}

/** A refresh that answers only when the test says, so the room can change while it's out. */
function refreshAnsweredLater() {
  const answer = Promise.withResolvers<Awaited<ReturnType<FetchRate>>>();
  return { refresh: vi.fn<FetchRate>(() => answer.promise), answer };
}

/** A clock that tells the time the test sets. */
function fakeClock(start: number) {
  let time = start;
  return {
    now: () => time,
    set: (to: number) => {
      time = to;
    },
  };
}

type Exchange = ReturnType<typeof useExchangeRate>;

async function setup(rates: RateService, timeZone = 'UTC') {
  const doc = new Y.Doc();
  const store = new ReceiptStore(doc);
  store.setMeta('currency', eur);
  const showToast = vi.fn();
  const clock = fakeClock(openedAt);
  const hook = await renderHook(() => {
    const snapshot = useReceiptStore(store);
    return useExchangeRate(store, snapshot, rates, clock.now, showToast, () => timeZone);
  });
  function current() {
    return hook.result.current;
  }
  // The room's rate as text and numbers, as the room stores it: no display currency is `''`, no
  // rate is 0 and no rate date is `''`.
  function rate() {
    const { currency, displayCurrency, rate, rateDate } = store.getSnapshot();
    return {
      currency,
      displayCurrency: displayCurrency ?? '',
      rate: rate ?? 0,
      rateDate: rateDateText(rateDate) ?? '',
    };
  }
  // Another person in the room, whose changes reach this one as they would over the network.
  function peerSetsRate(displayCurrency: string, rate: number, rateDate: string) {
    const peerDoc = new Y.Doc();
    Y.applyUpdate(peerDoc, Y.encodeStateAsUpdate(doc));
    new ReceiptStore(peerDoc).setExchangeRate(...exchangeRate(displayCurrency, rate, rateDate));
    Y.applyUpdate(doc, Y.encodeStateAsUpdate(peerDoc));
  }
  // Shows the receipt in dollars at 1.08, and has a refresh of that rate fail.
  async function failRefresh() {
    await hook.act(() => store.setExchangeRate(...exchangeRate('USD', 1.08, '2026-11-20')));
    await hook.act(() => current().refreshRate());
    expect(current().refresh).toEqual(failed);
  }
  return {
    act: hook.act,
    unmount: hook.unmount,
    doc,
    clock,
    current,
    rate,
    store,
    showToast,
    peerSetsRate,
    failRefresh,
  };
}

describe('useExchangeRate', () => {
  it('shows the receipt in the currency chosen, at the rate fetched from the receipt currency', async () => {
    const get = fetchesRate(1.08, '2026-11-20');
    const refresh = fetchesRate(1.09, '2026-11-21');
    const hook = await setup({ get, refresh });
    await hook.act(() => hook.current().changeDisplayCurrency(usd));
    expect(get).toHaveBeenCalledExactlyOnceWith('EUR', 'USD');
    expect(refresh).not.toHaveBeenCalled();
    await expect.poll(hook.rate).toEqual({
      currency: 'EUR',
      displayCurrency: 'USD',
      rate: 1.08,
      rateDate: '2026-11-20',
    });
  });

  it('refreshes the rate to the display currency, from the receipt currency, when asked to', async () => {
    const get = fetchesRate(1.08, '2026-11-20');
    const refresh = fetchesRate(1.09, '2026-11-21');
    const hook = await setup({ get, refresh });
    await hook.act(() => hook.store.setExchangeRate(...exchangeRate('USD', 1.08, '2026-11-20')));
    await hook.act(() => hook.current().refreshRate());
    expect(refresh).toHaveBeenCalledExactlyOnceWith('EUR', 'USD');
    expect(get).not.toHaveBeenCalled();
    await expect.poll(hook.rate).toEqual({
      currency: 'EUR',
      displayCurrency: 'USD',
      rate: 1.09,
      rateDate: '2026-11-21',
    });
  });

  it('keeps the rate it has, and says the refresh failed, when no new rate can be fetched', async () => {
    const get = fetchesRate(1.08, '2026-11-20');
    const refresh = vi.fn<FetchRate>(() => Promise.resolve(null));
    const hook = await setup({ get, refresh });
    await hook.act(() => hook.store.setExchangeRate(...exchangeRate('USD', 1.08, '2026-11-20')));
    await hook.act(() => hook.current().refreshRate());
    expect(hook.current().refresh).toEqual(failed);
    expect(hook.rate()).toEqual({
      currency: 'EUR',
      displayCurrency: 'USD',
      rate: 1.08,
      rateDate: '2026-11-20',
    });
    expect(hook.showToast).not.toHaveBeenCalled();
  });

  it('says a refresh that throws failed, and lets the next refresh go out', async () => {
    const refresh = vi
      .fn<FetchRate>()
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce({ rate: 1.09, date: '2026-11-21' });
    const hook = await setup({ get: fetchesRate(1.08, '2026-11-20'), refresh });
    await hook.act(() => hook.store.setExchangeRate(...exchangeRate('USD', 1.08, '2026-11-20')));
    await hook.act(() => hook.current().refreshRate());
    expect(hook.current().refresh).toEqual(failed);
    expect(hook.rate().rate).toBe(1.08);
    await hook.act(() => hook.current().refreshRate());
    expect(refresh).toHaveBeenCalledTimes(2);
    expect(hook.current().refresh.status).toBe('updated');
    expect(hook.rate().rate).toBe(1.09);
  });

  it('clears a failed refresh once a later refresh succeeds', async () => {
    const get = fetchesRate(1.08, '2026-11-20');
    const refresh = vi
      .fn<FetchRate>()
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ rate: 1.09, date: '2026-11-21' });
    const hook = await setup({ get, refresh });
    await hook.act(() => hook.store.setExchangeRate(...exchangeRate('USD', 1.08, '2026-11-20')));
    await hook.act(() => hook.current().refreshRate());
    expect(hook.current().refresh).toEqual(failed);
    await hook.act(() => hook.current().refreshRate());
    expect(hook.current().refresh.status).toBe('updated');
    expect(hook.rate().rate).toBe(1.09);
  });

  it('clears a failed refresh once a later refresh gives the same rate', async () => {
    const refresh = vi
      .fn<FetchRate>()
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ rate: 1.08, date: '2026-11-20' });
    const hook = await setup({ get: fetchesRate(1.08, '2026-11-20'), refresh });
    await hook.failRefresh();
    await hook.act(() => hook.current().refreshRate());
    expect(hook.current().refresh.status).toBe('unchanged');
  });

  it('clears a failed refresh when someone else in the room changes the rate', async () => {
    const hook = await setup(getsOnly(fetchesRate(1.08, '2026-11-20')));
    await hook.failRefresh();
    await hook.act(() => hook.peerSetsRate('USD', 1.1, '2026-11-21'));
    expect(hook.rate().rate).toBe(1.1);
    expect(hook.current().refresh).toEqual(idle);
  });

  it.each([
    ['the display currency changes', (exchange: Exchange) => exchange.changeDisplayCurrency(gbp)],
    ['the receipt currency changes', (exchange: Exchange) => exchange.changeCurrency(gbp)],
    ['a rate is typed', (exchange: Exchange) => exchange.setRate(rateSchema.decode(1.1))],
  ])('clears a failed refresh when %s', async (_case, change) => {
    const hook = await setup(getsOnly(fetchesRate(0.86, '2026-11-21')));
    await hook.failRefresh();
    await hook.act(() => change(hook.current()));
    expect(hook.current().refresh).toEqual(idle);
  });

  describe('when the room changes while a refresh is out', () => {
    it('ignores a refresh that fails after the receipt currency changed', async () => {
      const { refresh, answer } = refreshAnsweredLater();
      const hook = await setup({ get: fetchesRate(1.27, '2026-11-21'), refresh });
      await hook.act(() => hook.store.setExchangeRate(...exchangeRate('USD', 1.08, '2026-11-20')));
      let refreshing = Promise.resolve();
      await hook.act(() => {
        refreshing = hook.current().refreshRate();
      });
      await hook.act(() => hook.current().changeCurrency(gbp));
      await expect.poll(() => hook.rate().rate).toBe(1.27);
      await hook.act(async () => {
        answer.resolve(null);
        await refreshing;
      });
      expect(hook.current().refresh).toEqual(idle);
    });

    it('ignores a refresh that succeeds after the receipt currency changed', async () => {
      const { refresh, answer } = refreshAnsweredLater();
      const hook = await setup({ get: fetchesRate(1.27, '2026-11-21'), refresh });
      await hook.act(() => hook.store.setExchangeRate(...exchangeRate('USD', 1.08, '2026-11-20')));
      let refreshing = Promise.resolve();
      await hook.act(() => {
        refreshing = hook.current().refreshRate();
      });
      await hook.act(() => hook.current().changeCurrency(gbp));
      await expect.poll(() => hook.rate().rate).toBe(1.27);
      await hook.act(async () => {
        answer.resolve({ rate: 1.09, date: '2026-11-22' });
        await refreshing;
      });
      expect(hook.rate()).toEqual({
        currency: 'GBP',
        displayCurrency: 'USD',
        rate: 1.27,
        rateDate: '2026-11-21',
      });
    });
  });

  describe('while a refresh is out, and once it ends', () => {
    /** Shows the receipt in dollars at 1.08, and asks for a refresh that answers when told. */
    async function refreshOut() {
      const { refresh, answer } = refreshAnsweredLater();
      const hook = await setup({ get: fetchesRate(0.86, '2026-11-20'), refresh });
      await hook.act(() => hook.store.setExchangeRate(...exchangeRate('USD', 1.08, '2026-11-20')));
      let refreshing = Promise.resolve();
      await hook.act(() => {
        refreshing = hook.current().refreshRate();
      });
      async function answerWith(result: Awaited<ReturnType<FetchRate>>) {
        hook.clock.set(answeredAt);
        await hook.act(async () => {
          answer.resolve(result);
          await refreshing;
        });
      }
      return { ...hook, refresh, answerWith };
    }

    it('is refreshing until the answer arrives, then says the rate was updated, and when', async () => {
      const hook = await refreshOut();
      expect(hook.current().refresh).toEqual<RefreshStatus>({
        status: 'refreshing',
        checkedAt: null,
      });
      await hook.answerWith({ rate: 1.09, date: '2026-11-21' });
      expect(hook.current().refresh).toEqual<RefreshStatus>({
        status: 'updated',
        checkedAt: answeredAt,
      });
    });

    it.each([
      {
        gives: 'the same rate, from a later day',
        result: { rate: 1.08, date: '2026-11-21' },
        status: 'updated',
      },
      {
        gives: 'a new rate, from the same day',
        result: { rate: 1.09, date: '2026-11-20' },
        status: 'updated',
      },
      {
        gives: 'the same rate, from the same day',
        result: { rate: 1.08, date: '2026-11-20' },
        status: 'unchanged',
      },
    ] as const)(
      'says the rate is $status when the provider gives $gives',
      async ({ result, status }) => {
        const hook = await refreshOut();
        await hook.answerWith(result);
        expect(hook.current().refresh).toEqual<RefreshStatus>({ status, checkedAt: answeredAt });
      },
    );

    it('sends no second request when asked again while one is out', async () => {
      const hook = await refreshOut();
      await hook.act(() => hook.current().refreshRate());
      expect(hook.refresh).toHaveBeenCalledOnce();
      await hook.answerWith({ rate: 1.09, date: '2026-11-21' });
      expect(hook.current().refresh.status).toBe('updated');
      expect(hook.rate().rate).toBe(1.09);
    });

    it('stops refreshing, and says so, when the refresh fails', async () => {
      const hook = await refreshOut();
      await hook.answerWith(null);
      expect(hook.current().refresh).toEqual(failed);
    });

    it('stops showing the refresh once the room changes, and ignores its answer', async () => {
      const hook = await refreshOut();
      await hook.act(() => hook.peerSetsRate('USD', 1.1, '2026-11-21'));
      expect(hook.current().refresh).toEqual(idle);
      await hook.answerWith({ rate: 1.09, date: '2026-11-22' });
      expect(hook.current().refresh).toEqual(idle);
      expect(hook.rate().rate).toBe(1.1);
    });

    it('lets a refresh for another display currency go out while the first is out', async () => {
      const hook = await refreshOut();
      await hook.act(() => hook.current().changeDisplayCurrency(gbp));
      await expect.poll(() => hook.rate().rate).toBe(0.86);
      expect(hook.current().refresh).toEqual(idle);
      await hook.act(() => {
        void hook.current().refreshRate();
      });
      expect(hook.refresh).toHaveBeenCalledTimes(2);
      expect(hook.refresh).toHaveBeenLastCalledWith('EUR', 'GBP');
      expect(hook.current().refresh.status).toBe('refreshing');
    });

    it('leaves nothing refreshing once the room is back on a rate whose refresh ended elsewhere', async () => {
      const hook = await refreshOut();
      await hook.act(() => hook.peerSetsRate('GBP', 0.86, '2026-11-20'));
      await hook.answerWith(null);
      await hook.act(() => hook.peerSetsRate('USD', 1.08, '2026-11-20'));
      expect(hook.current().refresh).toEqual(idle);
      await hook.act(() => {
        void hook.current().refreshRate();
      });
      expect(hook.refresh).toHaveBeenCalledTimes(2);
    });

    it('still shows a refresh out for a rate the room comes back to, and sends no second one', async () => {
      const hook = await refreshOut();
      await hook.act(() => hook.peerSetsRate('GBP', 0.86, '2026-11-20'));
      await hook.act(() => {
        void hook.current().refreshRate();
      });
      await hook.act(() => hook.peerSetsRate('USD', 1.08, '2026-11-20'));
      expect(hook.current().refresh.status).toBe('refreshing');
      await hook.act(() => {
        void hook.current().refreshRate();
      });
      expect(hook.refresh).toHaveBeenCalledTimes(2);
    });

    it('says nothing of an update once someone else in the room changes the rate', async () => {
      const hook = await refreshOut();
      await hook.answerWith({ rate: 1.09, date: '2026-11-21' });
      await hook.act(() => hook.peerSetsRate('USD', 1.1, '2026-11-22'));
      expect(hook.current().refresh).toEqual(idle);
    });

    it('writes the answer to the room after the editor has gone', async () => {
      const hook = await refreshOut();
      await hook.unmount();
      await hook.answerWith({ rate: 1.09, date: '2026-11-21' });
      expect(hook.rate()).toEqual({
        currency: 'EUR',
        displayCurrency: 'USD',
        rate: 1.09,
        rateDate: '2026-11-21',
      });
    });

    it('writes no answer after the editor has gone when the room has changed its rate', async () => {
      const hook = await refreshOut();
      await hook.unmount();
      hook.peerSetsRate('USD', 1.1, '2026-11-21');
      await hook.answerWith({ rate: 1.09, date: '2026-11-22' });
      expect(hook.rate()).toEqual({
        currency: 'EUR',
        displayCurrency: 'USD',
        rate: 1.1,
        rateDate: '2026-11-21',
      });
    });
  });

  describe('when it last checked the rate', () => {
    // A refresh that gives 1.09, then one that the test answers.
    async function checkedThenOut() {
      const later = Promise.withResolvers<Awaited<ReturnType<FetchRate>>>();
      const refresh = vi
        .fn<FetchRate>()
        .mockResolvedValueOnce({ rate: 1.09, date: '2026-11-21' })
        .mockReturnValueOnce(later.promise);
      const hook = await setup({ get: fetchesRate(1.08, '2026-11-20'), refresh });
      await hook.act(() => hook.store.setExchangeRate(...exchangeRate('USD', 1.08, '2026-11-20')));
      hook.clock.set(answeredAt);
      await hook.act(() => hook.current().refreshRate());
      let refreshing = Promise.resolve();
      await hook.act(() => {
        refreshing = hook.current().refreshRate();
      });
      async function answerWith(result: Awaited<ReturnType<FetchRate>>) {
        await hook.act(async () => {
          later.resolve(result);
          await refreshing;
        });
      }
      return { ...hook, answerWith };
    }

    it('keeps the time through a later refresh, and beside a later failure', async () => {
      const hook = await checkedThenOut();
      expect(hook.current().refresh).toEqual<RefreshStatus>({
        status: 'refreshing',
        checkedAt: answeredAt,
      });
      await hook.answerWith(null);
      expect(hook.current().refresh).toEqual<RefreshStatus>({
        status: 'failed',
        checkedAt: answeredAt,
      });
    });

    it('drops the time once someone else in the room changes the rate', async () => {
      const hook = await checkedThenOut();
      await hook.answerWith(null);
      await hook.act(() => hook.peerSetsRate('USD', 1.1, '2026-11-22'));
      expect(hook.current().refresh).toEqual(idle);
    });
  });

  it('shows the receipt currency only, with no rate, when no rate can be fetched', async () => {
    const fetchRate = vi.fn<FetchRate>(() => Promise.resolve(null));
    const hook = await setup(getsOnly(fetchRate));
    await hook.act(() => hook.current().changeDisplayCurrency(usd));
    await expect
      .poll(() => hook.showToast.mock.calls)
      .toEqual([['Exchange rate unavailable offline; showing receipt currency only.']]);
    expect(hook.rate()).toEqual({
      currency: 'EUR',
      displayCurrency: 'USD',
      rate: 0,
      rateDate: '',
    });
  });

  it('stops converting, without fetching, when the display currency is cleared or is the receipt currency', async () => {
    const fetchRate = fetchesRate(1.08, '2026-11-20');
    const hook = await setup(getsOnly(fetchRate));
    await hook.act(() => hook.store.setExchangeRate(...exchangeRate('USD', 1.08, '2026-11-20')));
    await hook.act(() => hook.current().changeDisplayCurrency(eur));
    expect(hook.rate()).toEqual({ currency: 'EUR', displayCurrency: '', rate: 0, rateDate: '' });
    await hook.act(() => hook.store.setExchangeRate(...exchangeRate('USD', 1.08, '2026-11-20')));
    await hook.act(() => hook.current().changeDisplayCurrency(null));
    expect(hook.rate()).toEqual({ currency: 'EUR', displayCurrency: '', rate: 0, rateDate: '' });
    expect(fetchRate).not.toHaveBeenCalled();
  });

  it('fetches the rate from the new receipt currency when the receipt currency changes', async () => {
    const fetchRate = fetchesRate(1.27, '2026-11-21');
    const hook = await setup(getsOnly(fetchRate));
    await hook.act(() => hook.store.setExchangeRate(...exchangeRate('USD', 1.08, '2026-11-20')));
    await hook.act(() => hook.current().changeCurrency(gbp));
    expect(fetchRate).toHaveBeenCalledExactlyOnceWith('GBP', 'USD');
    await expect.poll(hook.rate).toEqual({
      currency: 'GBP',
      displayCurrency: 'USD',
      rate: 1.27,
      rateDate: '2026-11-21',
    });
  });

  it('fetches no rate when the receipt currency changes while it is shown in its own currency', async () => {
    const fetchRate = fetchesRate(1.27, '2026-11-21');
    const hook = await setup(getsOnly(fetchRate));
    await hook.act(() => hook.current().changeCurrency(gbp));
    expect(hook.rate()).toEqual({ currency: 'GBP', displayCurrency: '', rate: 0, rateDate: '' });
    expect(fetchRate).not.toHaveBeenCalled();
  });

  it('uses the rate typed in, dated today', async () => {
    const hook = await setup(getsOnly(fetchesRate(1.08, '2026-11-20')));
    await hook.act(() => hook.store.setExchangeRate(...exchangeRate('USD', 1.08, '2026-11-20')));
    await hook.act(() => hook.current().setRate(rateSchema.decode(1.1)));
    expect(hook.rate()).toEqual({
      currency: 'EUR',
      displayCurrency: 'USD',
      rate: 1.1,
      rateDate: '2026-11-24',
    });
  });

  it("dates a rate typed in with the person's own day, which may not be the UTC day", async () => {
    // 12:00 UTC on 24 November is 02:00 on 25 November in Kiritimati, fourteen hours ahead.
    const hook = await setup(getsOnly(fetchesRate(1.08, '2026-11-20')), 'Pacific/Kiritimati');
    await hook.act(() => hook.store.setExchangeRate(...exchangeRate('USD', 1.08, '2026-11-20')));
    await hook.act(() => hook.current().setRate(rateSchema.decode(1.1)));
    expect(hook.rate().rateDate).toBe('2026-11-25');
  });

  it('shows the receipt currency only, with no rate, when the rate fetched is no rate above 0', async () => {
    const hook = await setup(getsOnly(fetchesRate(0, '2026-11-20')));
    await hook.act(() => hook.current().changeDisplayCurrency(usd));
    await expect
      .poll(() => hook.showToast.mock.calls)
      .toEqual([['Exchange rate unavailable offline; showing receipt currency only.']]);
    expect(hook.rate()).toEqual({
      currency: 'EUR',
      displayCurrency: 'USD',
      rate: 0,
      rateDate: '',
    });
  });

  it('says a refresh failed, and keeps the rate it has, when the rate it gives is no rate above 0', async () => {
    const hook = await setup({
      get: fetchesRate(1.08, '2026-11-20'),
      refresh: fetchesRate(0, '2026-11-21'),
    });
    await hook.act(() => hook.store.setExchangeRate(...exchangeRate('USD', 1.08, '2026-11-20')));
    await hook.act(() => hook.current().refreshRate());
    expect(hook.current().refresh).toEqual(failed);
    expect(hook.rate()).toEqual({
      currency: 'EUR',
      displayCurrency: 'USD',
      rate: 1.08,
      rateDate: '2026-11-20',
    });
  });

  it("writes the rate fetched with no date when its date isn't a day", async () => {
    const hook = await setup(getsOnly(fetchesRate(1.08, '2026-02-30')));
    await hook.act(() => hook.current().changeDisplayCurrency(usd));
    await expect.poll(hook.rate).toEqual({
      currency: 'EUR',
      displayCurrency: 'USD',
      rate: 1.08,
      rateDate: '',
    });
    expect(hook.showToast).not.toHaveBeenCalled();
  });

  it('writes no rate and no date when the rate typed in is cleared', async () => {
    const hook = await setup(getsOnly(fetchesRate(1.08, '2026-11-20')));
    await hook.act(() => hook.store.setExchangeRate(...exchangeRate('USD', 1.08, '2026-11-20')));
    await hook.act(() => hook.current().setRate(null));
    expect(hook.rate()).toEqual({
      currency: 'EUR',
      displayCurrency: 'USD',
      rate: 0,
      rateDate: '',
    });
  });
});
