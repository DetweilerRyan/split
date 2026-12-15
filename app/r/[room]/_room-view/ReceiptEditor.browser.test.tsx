import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { userEvent } from 'vitest/browser';

import { currencyCodeSchema } from '@/domain/money/currency';
import { rateDateText } from '@/domain/money/rateDate';
import {
  type CachedRate,
  type ExchangeRateDeps,
  getExchangeRate,
  refreshExchangeRate,
} from '@/services/exchangeRates';
import { storeOver } from '@/sync/receiptStore.testing';

import type { RateFetcher } from './exchangeRateState';
import { fakePageHide } from './pageHide.testing';
import { ReceiptEditor } from './ReceiptEditor';
import { fakeViewerLocale } from './viewerLocale.testing';

// 14:00 UTC on 30 November 2026, when the editor opens: 15:00 in Rome, the person's time zone.
const openedAt = Temporal.Instant.from('2026-11-30T14:00Z').epochMilliseconds;

/** How long a cached rate is used without asking the provider again: 12 hours, as the root sets. */
const RATE_FRESH_FOR_MS = 12 * 60 * 60 * 1000;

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

// The editor runs for real over a real store and the real exchange-rate service, which runs over a
// fake network, an in-memory cache and a fake clock.
async function renderEditor() {
  const clock = fakeClock(openedAt);
  const store = storeOver();
  store.setMeta('title', 'Trattoria Da Enzo');
  store.setMeta('currency', currencyCodeSchema.decode('EUR'));
  const rates = new Map<string, CachedRate>();
  const network = vi.fn<ExchangeRateDeps['fetch']>((url) => {
    const quote = new URL(url).searchParams.get('symbols') ?? '';
    return Promise.resolve({
      ok: true,
      status: 200,
      json: () => Promise.resolve({ date: '2026-11-20', rates: { [quote]: 1.08 } }),
    });
  });
  const sources: ExchangeRateDeps = {
    cache: {
      read: (key) => Promise.resolve(rates.get(key)),
      write: (key, rate) => Promise.resolve(void rates.set(key, rate)),
    },
    fetch: network,
  };
  const rateFetcher: RateFetcher = {
    get: (base, quote) => getExchangeRate(base, quote, clock.now(), sources, RATE_FRESH_FOR_MS),
    refresh: (base, quote) => refreshExchangeRate(base, quote, clock.now(), sources),
  };
  const notify = vi.fn<(message: string) => void>();
  const screen = await render(
    <ReceiptEditor deps={{ store, rateFetcher, now: clock.now }} notify={notify} />,
    // A person in Rome, whose day a typed rate is dated with, and the time one was checked shown in.
    {
      wrapper: fakeViewerLocale({ timeZone: 'Europe/Rome', within: fakePageHide().wrapper })
        .wrapper,
    },
  );
  return { screen, store, network, notify, clock };
}

describe('ReceiptEditor', () => {
  it("shows the room's receipt, and saves the title you type to it", async () => {
    const { screen, store } = await renderEditor();
    const title = screen.getByRole('textbox', { name: 'Receipt title' });
    await expect.element(title).toHaveValue('Trattoria Da Enzo');
    await userEvent.fill(title, 'Da Enzo');
    expect(store.getSnapshot().title).toBe('Da Enzo');
  });

  it('adds the item you describe to the room', async () => {
    const { screen, store } = await renderEditor();
    await userEvent.fill(screen.getByRole('textbox', { name: 'New item name' }), 'Bread');
    await userEvent.fill(screen.getByRole('textbox', { name: 'New item price' }), '3');
    await userEvent.click(screen.getByRole('button', { name: 'Add' }));
    expect(store.getSnapshot().items.map((item) => item.name)).toStrictEqual(['Bread']);
  });

  it('fetches the rate to the currency you convert to, and shows it', async () => {
    const { screen, network } = await renderEditor();
    await userEvent.selectOptions(
      screen.getByRole('combobox', { name: 'Show what everyone owes in (optional)' }),
      'USD',
    );
    await expect
      .element(screen.getByRole('textbox', { name: /^Rate \(1 EUR = \? USD\)/ }))
      .toHaveValue('1.08');
    expect(network).toHaveBeenCalledExactlyOnceWith(
      expect.stringContaining('?base=EUR&symbols=USD'),
    );
  });

  it("tells you when the rate can't be fetched", async () => {
    const { screen, network, notify } = await renderEditor();
    network.mockResolvedValue({ ok: false, status: 503, json: () => Promise.resolve({}) });
    await userEvent.selectOptions(
      screen.getByRole('combobox', { name: 'Show what everyone owes in (optional)' }),
      'USD',
    );
    await expect
      .poll(() => notify.mock.calls)
      .toStrictEqual([["Couldn't get a rate. Type one, or refresh when you're online."]]);
  });

  it('fetches the rate again for a new receipt currency, while converting', async () => {
    const { screen, network } = await renderEditor();
    await userEvent.selectOptions(
      screen.getByRole('combobox', { name: 'Show what everyone owes in (optional)' }),
      'USD',
    );
    await userEvent.selectOptions(
      screen.getByRole('combobox', { name: 'Receipt currency' }),
      'GBP',
    );
    await expect.poll(() => network.mock.calls.at(-1)?.[0]).toContain('?base=GBP&symbols=USD');
    await expect
      .element(screen.getByRole('textbox', { name: /^Rate \(1 GBP = \? USD\)/ }))
      .toHaveValue('1.08');
  });

  it('fetches the rate again, past the cache, when you press refresh', async () => {
    const { screen, network } = await renderEditor();
    await userEvent.selectOptions(
      screen.getByRole('combobox', { name: 'Show what everyone owes in (optional)' }),
      'USD',
    );
    const rate = screen.getByRole('textbox', { name: /^Rate \(1 EUR = \? USD\)/ });
    await expect.element(rate).toHaveValue('1.08');
    network.mockResolvedValue({
      ok: true,
      status: 200,
      json: () => Promise.resolve({ date: '2026-11-21', rates: { USD: 1.09 } }),
    });
    await userEvent.click(screen.getByRole('button', { name: 'Refresh' }));
    await expect.element(rate).toHaveValue('1.09');
    expect(network).toHaveBeenCalledTimes(2);
  });

  describe('while a refresh is out, and once it ends', () => {
    // 14:05 UTC on 30 November 2026, when the provider answers the refresh.
    const answeredAt = Temporal.Instant.from('2026-11-30T14:05Z').epochMilliseconds;

    /** Converts to dollars, then presses refresh, which the provider answers with `rate` when told. */
    async function refreshOut(rate: number) {
      const editor = await renderEditor();
      const { screen, network, clock } = editor;
      await userEvent.selectOptions(
        screen.getByRole('combobox', { name: 'Show what everyone owes in (optional)' }),
        'USD',
      );
      const rateField = screen.getByRole('textbox', { name: /^Rate \(1 EUR = \? USD\)/ });
      await expect.element(rateField).toHaveValue('1.08');
      const response = Promise.withResolvers<Awaited<ReturnType<ExchangeRateDeps['fetch']>>>();
      network.mockReturnValueOnce(response.promise);
      await userEvent.click(screen.getByRole('button', { name: 'Refresh' }));
      function answer() {
        clock.set(answeredAt);
        response.resolve({
          ok: true,
          status: 200,
          json: () => Promise.resolve({ date: '2026-11-20', rates: { USD: rate } }),
        });
      }
      return { ...editor, rateField, answer };
    }

    it('says it is refreshing, and sends no second request when pressed again', async () => {
      const { screen, network, rateField, answer } = await refreshOut(1.09);
      const button = screen.getByRole('button', { name: 'Refreshing…' });
      await expect.element(button).toHaveAttribute('aria-disabled', 'true');
      await expect.element(rateField).toHaveAccessibleDescription('Refreshing the rate…');
      await userEvent.keyboard('{Enter}');
      await expect.element(button).toHaveFocus();
      expect(network).toHaveBeenCalledTimes(2);
      answer();
      await expect.element(rateField).toHaveValue('1.09');
      expect(network).toHaveBeenCalledTimes(2);
    });

    it('says the rate was updated, and when it was checked, and keeps focus on the button', async () => {
      const { screen, rateField, answer } = await refreshOut(1.09);
      answer();
      await expect.element(rateField).toHaveAccessibleDescription('Rate updated Checked 3:05 PM');
      await expect.element(rateField).toHaveValue('1.09');
      await expect.element(rateField).toHaveAccessibleName('Rate (1 EUR = ? USD) · 2026-11-20');
      const button = screen.getByRole('button', { name: 'Refresh' });
      await expect.element(button).not.toHaveAttribute('aria-disabled');
      await expect.element(button).toHaveFocus();
    });

    it('keeps the refresh going when you pass through the rate field without changing it', async () => {
      const { store, rateField, answer } = await refreshOut(1.09);
      await userEvent.click(rateField);
      await userEvent.tab();
      answer();
      await expect.element(rateField).toHaveAccessibleDescription('Rate updated Checked 3:05 PM');
      await expect.element(rateField).toHaveValue('1.09');
      expect(rateDateText(store.getSnapshot().rateDate)).toBe('2026-11-20');
    });

    it('says the rate is unchanged when the provider gives the same one', async () => {
      const { screen, rateField, answer } = await refreshOut(1.08);
      answer();
      await expect.element(rateField).toHaveAccessibleDescription('Rate unchanged Checked 3:05 PM');
      await expect.element(screen.getByText('Checked 3:05 PM')).toBeVisible();
    });
    it('offers to refresh another display currency while the first refresh is out', async () => {
      const { screen, network } = await refreshOut(1.09);
      await userEvent.selectOptions(
        screen.getByRole('combobox', { name: 'Show what everyone owes in (optional)' }),
        'GBP',
      );
      await expect
        .element(screen.getByRole('textbox', { name: /^Rate \(1 EUR = \? GBP\)/ }))
        .toHaveValue('1.08');
      const button = screen.getByRole('button', { name: 'Refresh' });
      await expect.element(button).not.toHaveAttribute('aria-disabled');
      await userEvent.click(button);
      await expect.poll(() => network.mock.calls.at(-1)?.[0]).toContain('?base=EUR&symbols=GBP');
    });
  });

  it('keeps the rate you type, dated today', async () => {
    const { screen, store } = await renderEditor();
    await userEvent.selectOptions(
      screen.getByRole('combobox', { name: 'Show what everyone owes in (optional)' }),
      'USD',
    );
    const rate = screen.getByRole('textbox', { name: /^Rate \(1 EUR = \? USD\)/ });
    await expect.element(rate).toHaveValue('1.08');
    await userEvent.fill(rate, '1.5');
    await userEvent.tab();
    expect(store.getSnapshot().rate).toBe(1.5);
    expect(rateDateText(store.getSnapshot().rateDate)).toBe('2026-11-30');
  });
});
