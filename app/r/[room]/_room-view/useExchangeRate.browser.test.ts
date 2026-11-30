import { describe, expect, it, vi } from 'vitest';
import { renderHook } from 'vitest-browser-react';
import * as Y from 'yjs';
import { ReceiptStore, useReceiptStore } from '@/sync/useReceiptStore';
import { type FetchRate, type RateService, useExchangeRate } from './useExchangeRate';

function fetchesRate(rate: number, date: string) {
  return vi.fn<FetchRate>(() => Promise.resolve({ rate, date }));
}

/** Rates that `get` gives; `refresh` gives none. */
function getsOnly(get: FetchRate): RateService {
  return { get, refresh: vi.fn<FetchRate>() };
}

async function setup(rates: RateService) {
  const store = new ReceiptStore(new Y.Doc());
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
  return { act: hook.act, current, rate, store, showToast };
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
    expect(hook.current().refresh).toBe('failed');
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
    expect(hook.current().refresh).toBe('failed');
    await hook.act(() => hook.current().refreshRate());
    expect(hook.current().refresh).toBe('ok');
    expect(hook.rate().rate).toBe(1.09);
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
