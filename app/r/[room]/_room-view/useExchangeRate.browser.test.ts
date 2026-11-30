import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderHook } from 'vitest-browser-react';
import * as Y from 'yjs';
import { ReceiptStore, useReceiptStore } from '@/sync/useReceiptStore';
import {
  type FetchRate,
  type RateService,
  type RefreshStatus,
  useExchangeRate,
} from './useExchangeRate';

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

type Exchange = ReturnType<typeof useExchangeRate>;

async function setup(rates: RateService) {
  const doc = new Y.Doc();
  const store = new ReceiptStore(doc);
  store.setMeta('currency', 'EUR');
  const showToast = vi.fn();
  const hook = await renderHook(() => {
    const snapshot = useReceiptStore(store);
    return useExchangeRate(store, snapshot, rates, showToast);
  });
  function current() {
    return hook.result.current;
  }
  function rate() {
    const { currency, displayCurrency, rate, rateDate } = store.getSnapshot();
    return { currency, displayCurrency, rate, rateDate };
  }
  // Another person in the room, whose changes reach this one as they would over the network.
  function peerSetsRate(displayCurrency: string, rate: number, rateDate: string) {
    const peerDoc = new Y.Doc();
    Y.applyUpdate(peerDoc, Y.encodeStateAsUpdate(doc));
    new ReceiptStore(peerDoc).setExchangeRate(displayCurrency, rate, rateDate);
    Y.applyUpdate(doc, Y.encodeStateAsUpdate(peerDoc));
  }
  // Shows the receipt in dollars at 1.08, and has a refresh of that rate fail.
  async function failRefresh() {
    await hook.act(() => store.setExchangeRate('USD', 1.08, '2026-11-20'));
    await hook.act(() => current().refreshRate());
    expect(current().refresh).toEqual<RefreshStatus>({ status: 'failed' });
  }
  return {
    act: hook.act,
    unmount: hook.unmount,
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
    await hook.act(() => hook.current().changeDisplayCurrency('USD'));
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
    await hook.act(() => hook.store.setExchangeRate('USD', 1.08, '2026-11-20'));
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
    await hook.act(() => hook.store.setExchangeRate('USD', 1.08, '2026-11-20'));
    await hook.act(() => hook.current().refreshRate());
    expect(hook.current().refresh).toEqual<RefreshStatus>({ status: 'failed' });
    expect(hook.rate()).toEqual({
      currency: 'EUR',
      displayCurrency: 'USD',
      rate: 1.08,
      rateDate: '2026-11-20',
    });
    expect(hook.showToast).not.toHaveBeenCalled();
  });

  it('clears a failed refresh once a later refresh succeeds', async () => {
    const get = fetchesRate(1.08, '2026-11-20');
    const refresh = vi
      .fn<FetchRate>()
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ rate: 1.09, date: '2026-11-21' });
    const hook = await setup({ get, refresh });
    await hook.act(() => hook.store.setExchangeRate('USD', 1.08, '2026-11-20'));
    await hook.act(() => hook.current().refreshRate());
    expect(hook.current().refresh).toEqual<RefreshStatus>({ status: 'failed' });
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
    expect(hook.current().refresh).toEqual<RefreshStatus>({ status: 'idle' });
  });

  it.each([
    ['the display currency changes', (exchange: Exchange) => exchange.changeDisplayCurrency('GBP')],
    ['the receipt currency changes', (exchange: Exchange) => exchange.changeCurrency('GBP')],
    ['a rate is typed', (exchange: Exchange) => exchange.setRate(1.1)],
  ])('clears a failed refresh when %s', async (_case, change) => {
    const hook = await setup(getsOnly(fetchesRate(0.86, '2026-11-21')));
    await hook.failRefresh();
    await hook.act(() => change(hook.current()));
    expect(hook.current().refresh).toEqual<RefreshStatus>({ status: 'idle' });
  });

  describe('when the room changes while a refresh is out', () => {
    it('ignores a refresh that fails after the receipt currency changed', async () => {
      const { refresh, answer } = refreshAnsweredLater();
      const hook = await setup({ get: fetchesRate(1.27, '2026-11-21'), refresh });
      await hook.act(() => hook.store.setExchangeRate('USD', 1.08, '2026-11-20'));
      let refreshing = Promise.resolve();
      await hook.act(() => {
        refreshing = hook.current().refreshRate();
      });
      await hook.act(() => hook.current().changeCurrency('GBP'));
      await expect.poll(() => hook.rate().rate).toBe(1.27);
      await hook.act(async () => {
        answer.resolve(null);
        await refreshing;
      });
      expect(hook.current().refresh).toEqual<RefreshStatus>({ status: 'idle' });
    });

    it('ignores a refresh that succeeds after the receipt currency changed', async () => {
      const { refresh, answer } = refreshAnsweredLater();
      const hook = await setup({ get: fetchesRate(1.27, '2026-11-21'), refresh });
      await hook.act(() => hook.store.setExchangeRate('USD', 1.08, '2026-11-20'));
      let refreshing = Promise.resolve();
      await hook.act(() => {
        refreshing = hook.current().refreshRate();
      });
      await hook.act(() => hook.current().changeCurrency('GBP'));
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
    // 14:05 UTC on 30 November 2026, when the refresh's answer arrives.
    const answeredAt = new Date('2026-11-30T14:05:00Z');

    afterEach(() => {
      vi.useRealTimers();
    });

    /** Shows the receipt in dollars at 1.08, and asks for a refresh that answers when told. */
    async function refreshOut() {
      const { refresh, answer } = refreshAnsweredLater();
      const hook = await setup({ get: fetchesRate(1.08, '2026-11-20'), refresh });
      await hook.act(() => hook.store.setExchangeRate('USD', 1.08, '2026-11-20'));
      let refreshing = Promise.resolve();
      await hook.act(() => {
        refreshing = hook.current().refreshRate();
      });
      async function answerWith(result: Awaited<ReturnType<FetchRate>>) {
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(answeredAt);
        await hook.act(async () => {
          answer.resolve(result);
          await refreshing;
        });
      }
      return { ...hook, refresh, answerWith };
    }

    it('is refreshing until the answer arrives, then says the rate was updated, and when', async () => {
      const hook = await refreshOut();
      expect(hook.current().refresh).toEqual<RefreshStatus>({ status: 'refreshing' });
      await hook.answerWith({ rate: 1.09, date: '2026-11-21' });
      expect(hook.current().refresh).toEqual<RefreshStatus>({
        status: 'updated',
        checkedAt: answeredAt.getTime(),
      });
    });

    it.each([
      ['the same rate, from a later day', { rate: 1.08, date: '2026-11-21' }, 'updated'],
      ['a new rate, from the same day', { rate: 1.09, date: '2026-11-20' }, 'updated'],
      ['the same rate, from the same day', { rate: 1.08, date: '2026-11-20' }, 'unchanged'],
    ] as const)('says the rate is %s: %s', async (_case, result, status) => {
      const hook = await refreshOut();
      await hook.answerWith(result);
      expect(hook.current().refresh).toEqual<RefreshStatus>({
        status,
        checkedAt: answeredAt.getTime(),
      });
    });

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
      expect(hook.current().refresh).toEqual<RefreshStatus>({ status: 'failed' });
    });

    it('stops refreshing, and says nothing of it, when the room changed while it was out', async () => {
      const hook = await refreshOut();
      await hook.act(() => hook.peerSetsRate('USD', 1.1, '2026-11-21'));
      expect(hook.current().refresh).toEqual<RefreshStatus>({ status: 'refreshing' });
      await hook.answerWith({ rate: 1.09, date: '2026-11-22' });
      expect(hook.current().refresh).toEqual<RefreshStatus>({ status: 'idle' });
    });

    it('says nothing of an update once someone else in the room changes the rate', async () => {
      const hook = await refreshOut();
      await hook.answerWith({ rate: 1.09, date: '2026-11-21' });
      await hook.act(() => hook.peerSetsRate('USD', 1.1, '2026-11-22'));
      expect(hook.current().refresh).toEqual<RefreshStatus>({ status: 'idle' });
    });

    it('leaves the room as it is when the editor goes before the answer arrives', async () => {
      const hook = await refreshOut();
      await hook.unmount();
      await hook.answerWith({ rate: 1.09, date: '2026-11-21' });
      expect(hook.rate()).toEqual({
        currency: 'EUR',
        displayCurrency: 'USD',
        rate: 1.08,
        rateDate: '2026-11-20',
      });
    });
  });

  it('shows the receipt currency only, with no rate, when no rate can be fetched', async () => {
    const fetchRate = vi.fn<FetchRate>(() => Promise.resolve(null));
    const hook = await setup(getsOnly(fetchRate));
    await hook.act(() => hook.current().changeDisplayCurrency('USD'));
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
    await hook.act(() => hook.store.setExchangeRate('USD', 1.08, '2026-11-20'));
    await hook.act(() => hook.current().changeDisplayCurrency('EUR'));
    expect(hook.rate()).toEqual({ currency: 'EUR', displayCurrency: '', rate: 0, rateDate: '' });
    await hook.act(() => hook.store.setExchangeRate('USD', 1.08, '2026-11-20'));
    await hook.act(() => hook.current().changeDisplayCurrency(''));
    expect(hook.rate()).toEqual({ currency: 'EUR', displayCurrency: '', rate: 0, rateDate: '' });
    expect(fetchRate).not.toHaveBeenCalled();
  });

  it('fetches the rate from the new receipt currency when the receipt currency changes', async () => {
    const fetchRate = fetchesRate(1.27, '2026-11-21');
    const hook = await setup(getsOnly(fetchRate));
    await hook.act(() => hook.store.setExchangeRate('USD', 1.08, '2026-11-20'));
    await hook.act(() => hook.current().changeCurrency('GBP'));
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
    await hook.act(() => hook.current().changeCurrency('GBP'));
    expect(hook.rate()).toEqual({ currency: 'GBP', displayCurrency: '', rate: 0, rateDate: '' });
    expect(fetchRate).not.toHaveBeenCalled();
  });

  it('uses the rate typed in, dated today', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-24T12:00:00Z'));
    const hook = await setup(getsOnly(fetchesRate(1.08, '2026-11-20')));
    await hook.act(() => hook.store.setExchangeRate('USD', 1.08, '2026-11-20'));
    await hook.act(() => hook.current().setRate(1.1));
    vi.useRealTimers();
    expect(hook.rate()).toEqual({
      currency: 'EUR',
      displayCurrency: 'USD',
      rate: 1.1,
      rateDate: '2026-11-24',
    });
  });
});
