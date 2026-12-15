import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { userEvent } from 'vitest/browser';

import { type RoomMeta, roomMetaSchema } from '@/domain/receipt/roomSnapshot';
import { storedDetails } from '@/domain/receipt/roomSnapshot.testing';

import { EditReceiptDrawer } from './EditReceiptDrawer';
import type { RefreshStatus } from './exchangeRateState';
import { fakePageHide } from './pageHide.testing';
import { fakeViewerLocale } from './viewerLocale.testing';

/** The receipt's details, as the room stores them. */
const receipt = {
  title: 'Trattoria Da Enzo',
  address: '',
  phone: '',
  website: '',
  purchasedAt: '',
  mealType: '',
  cardTipEur: 4,
  cashTipEur: 2.5,
  bankUsd: 0,
  currency: 'EUR',
  displayCurrency: '',
  rate: 0,
  rateDate: '',
};

const failed: RefreshStatus = { status: 'failed', checkedAt: null };

/** Shown in dollars at 1.08, the rate looked up on 6 March. */
const inDollars = { displayCurrency: 'USD', rate: 1.08, rateDate: '2026-03-06' } as const;

/**
 * Renders the drawer for the receipt with `details`, written as the room stores them, for a person
 * in `place`'s locale and time zone, en-US and UTC unless it names others, which a root provides.
 */
async function renderDrawer(
  details: Partial<Readonly<Record<keyof RoomMeta, unknown>>> = {},
  refresh: RefreshStatus = { status: 'idle', checkedAt: null },
  place: { readonly locale: string; readonly timeZone: string } = {
    locale: 'en-US',
    timeZone: 'UTC',
  },
) {
  const handlers = {
    onMeta: vi.fn(),
    onCurrency: vi.fn(),
    onDisplayCurrency: vi.fn(),
    onRefreshRate: vi.fn(),
    onRate: vi.fn(),
    onAddItem: vi.fn(),
  };
  const screen = await render(
    <EditReceiptDrawer
      snapshot={{
        ...roomMetaSchema.parse(storedDetails({ ...receipt, ...details })),
        participants: [],
        items: [],
        copy: 'current',
        whoIsHere: { status: 'online', here: [] },
      }}
      refresh={refresh}
      {...handlers}
    />,
    { wrapper: fakeViewerLocale({ ...place, within: fakePageHide().wrapper }).wrapper },
  );
  return { screen, ...handlers };
}

describe('EditReceiptDrawer: the receipt', () => {
  it('shows the title and renames the receipt to what you type', async () => {
    const { screen, onMeta } = await renderDrawer();
    const title = screen.getByRole('textbox', { name: 'Receipt title' });
    await expect.element(title).toHaveValue('Trattoria Da Enzo');
    await userEvent.fill(title, 'Da Enzo');
    expect(onMeta).toHaveBeenLastCalledWith('title', 'Da Enzo');
  });

  it("shows the receipt's currency and changes it to the one you choose", async () => {
    const { screen, onCurrency } = await renderDrawer();
    const currency = screen.getByRole('combobox', { name: 'Receipt currency' });
    await expect.element(currency).toHaveDisplayValue('EUR — Euro');
    await userEvent.selectOptions(currency, 'JPY');
    expect(onCurrency).toHaveBeenCalledExactlyOnceWith('JPY');
  });

  it('keeps a historic receipt currency the list does not offer, as its first choice', async () => {
    const { screen } = await renderDrawer({ currency: 'DEM' });
    const currency = screen.getByRole('combobox', { name: 'Receipt currency' });
    await expect.element(currency).toHaveValue('DEM');
    // Labelled with its code, then its name where the browser's ICU data knows one: WebKit's names
    // the German mark, Chromium's doesn't.
    await expect.element(currency.getByRole('option').first()).toMatchTextContent(/^DEM( — .+)?$/);
  });

  it('keeps a historic display currency the list does not offer, after "None"', async () => {
    const { screen } = await renderDrawer({ displayCurrency: 'DEM' });
    const display = screen.getByRole('combobox', { name: 'Show what everyone owes in (optional)' });
    await expect.element(display).toHaveValue('DEM');
    // Its name, as above, depends on the browser's ICU data.
    await expect.element(display.getByRole('option').nth(1)).toMatchTextContent(/^DEM( — .+)?$/);
  });

  it('offers the receipt currency and the display currency once each', async () => {
    const { screen } = await renderDrawer({ currency: 'EUR', displayCurrency: 'USD' });
    const currency = screen.getByRole('combobox', { name: 'Receipt currency' });
    const display = screen.getByRole('combobox', { name: 'Show what everyone owes in (optional)' });
    await expect.element(display).toHaveValue('USD');
    expect(currency.getByRole('option', { name: 'EUR — Euro' }).elements()).toHaveLength(1);
    expect(display.getByRole('option', { name: 'USD — US Dollar' }).elements()).toHaveLength(1);
  });

  it('shows a display currency the same as the receipt currency, once', async () => {
    const { screen } = await renderDrawer({ currency: 'EUR', displayCurrency: 'EUR' });
    const display = screen.getByRole('combobox', { name: 'Show what everyone owes in (optional)' });
    await expect.element(display).toHaveValue('EUR');
    expect(display.getByRole('option', { name: 'EUR — Euro' }).elements()).toHaveLength(1);
  });

  it('shows a stored receipt currency that is no ISO 4217 code as USD, and offers no XYZ', async () => {
    const { screen } = await renderDrawer({ currency: 'XYZ' });
    const currency = screen.getByRole('combobox', { name: 'Receipt currency' });
    await expect.element(currency).toHaveValue('USD');
    await expect.element(currency.getByRole('option', { name: /^XYZ/ })).not.toBeInTheDocument();
  });

  it("offers the decimal keyboard for the amounts, the rate and a new item's price", async () => {
    const { screen } = await renderDrawer(inDollars);
    for (const name of [
      'Bank charge (display currency)',
      'Tax (EUR)',
      'Service charge (EUR)',
      'Card tip (EUR)',
      'Cash tip (EUR)',
      /^Rate/,
      'New item price',
    ]) {
      await expect
        .element(screen.getByRole('textbox', { name }))
        .toHaveAttribute('inputmode', 'decimal');
    }
  });

  it('shows the tips and sets each to the amount you type', async () => {
    const { screen, onMeta } = await renderDrawer();
    const card = screen.getByRole('textbox', { name: 'Card tip (EUR)' });
    const cash = screen.getByRole('textbox', { name: 'Cash tip (EUR)' });
    await expect.element(card).toHaveValue('4.00');
    await expect.element(cash).toHaveValue('2.50');
    await userEvent.fill(card, '5.5');
    expect(onMeta).not.toHaveBeenCalled();
    await userEvent.tab();
    expect(onMeta).toHaveBeenLastCalledWith('cardTipEur', 5.5);
    await userEvent.fill(cash, '3');
    await userEvent.tab();
    expect(onMeta).toHaveBeenLastCalledWith('cashTipEur', 3);
  });

  it('shows the tax and service charge, 0 when there are none, and sets each to the amount you type', async () => {
    const { screen, onMeta } = await renderDrawer({ tax: 1.6 });
    const tax = screen.getByRole('textbox', { name: 'Tax (EUR)' });
    const service = screen.getByRole('textbox', { name: 'Service charge (EUR)' });
    await expect.element(tax).toHaveValue('1.60');
    await expect.element(service).toHaveValue('0.00');
    await userEvent.fill(tax, '2,40');
    await userEvent.tab();
    expect(onMeta).toHaveBeenLastCalledWith('tax', 2.4);
    await userEvent.fill(service, '3');
    await userEvent.tab();
    expect(onMeta).toHaveBeenLastCalledWith('serviceCharge', 3);
  });

  it("keeps a tax that isn't a number in its field, says so, and sets nothing", async () => {
    const { screen, onMeta } = await renderDrawer();
    const tax = screen.getByRole('textbox', { name: 'Tax (EUR)' });
    await userEvent.fill(tax, 'ten');
    await userEvent.tab();
    await expect.element(tax).toHaveValue('ten');
    await expect.element(tax).toHaveAccessibleDescription('Type a number, such as 12.50.');
    expect(onMeta).not.toHaveBeenCalled();
  });

  it.each([
    ['Tax (EUR)', '-0,01', 'Tax'],
    ['Service charge (EUR)', '-2', 'Service charge'],
  ])(
    'keeps a negative amount in the %s field, %j, says it cannot be negative, and sets nothing',
    async (name, text, term) => {
      const message = `${term} can't be negative. Type it as a discount, an item with a minus sign.`;
      const { screen, onMeta } = await renderDrawer();
      const field = screen.getByRole('textbox', { name, exact: true });
      await userEvent.fill(field, text);
      await userEvent.tab();
      await expect.element(field).toHaveValue(text);
      await expect.element(field).toHaveAccessibleDescription(message);
      expect(onMeta).not.toHaveBeenCalled();
    },
  );

  it('refuses a tax past the limit, giving the range from 0', async () => {
    const { screen, onMeta } = await renderDrawer();
    const tax = screen.getByRole('textbox', { name: 'Tax (EUR)' });
    await userEvent.fill(tax, '100000000000.01');
    await userEvent.tab();
    await expect
      .element(tax)
      .toHaveAccessibleDescription('Type an amount between 0 and 100 billion.');
    expect(onMeta).not.toHaveBeenCalled();
  });

  it('leaves a negative tax a peer stored out of its field, and shows it below, marked', async () => {
    const { screen } = await renderDrawer({ tax: -1.6 });
    const tax = screen.getByRole('textbox', { name: 'Tax (EUR)' });
    await expect.element(tax).toHaveValue('');
    await expect.element(tax).toHaveAccessibleDescription("-1.6 Can't read this amount");
  });

  it("leaves a service charge that isn't an amount out of its field, and shows it below, marked", async () => {
    const { screen } = await renderDrawer({ serviceCharge: 'two euros' });
    const service = screen.getByRole('textbox', { name: 'Service charge (EUR)', exact: true });
    await expect.element(service).toHaveValue('');
    await expect.element(service).toHaveAccessibleDescription("two euros Can't read this amount");
  });

  it('leaves the bank charge empty until there is one, and sets it to the amount you type', async () => {
    const { screen, onMeta } = await renderDrawer();
    const bank = screen.getByRole('textbox', { name: 'Bank charge (display currency)' });
    await expect.element(bank).toHaveValue('');
    await userEvent.fill(bank, '3.75');
    await userEvent.tab();
    expect(onMeta).toHaveBeenLastCalledWith('bankUsd', 3.75);
  });

  it('sets an amount to 0 when you clear its field', async () => {
    const { screen, onMeta } = await renderDrawer({ bankUsd: 12.4 });
    await userEvent.clear(screen.getByRole('textbox', { name: 'Bank charge (display currency)' }));
    await userEvent.tab();
    expect(onMeta).toHaveBeenLastCalledWith('bankUsd', 0);
  });

  it('sets a tip typed with a decimal comma to its number', async () => {
    const { screen, onMeta } = await renderDrawer();
    await userEvent.fill(screen.getByRole('textbox', { name: 'Card tip (EUR)' }), '12,50');
    await userEvent.tab();
    expect(onMeta).toHaveBeenCalledExactlyOnceWith('cardTipEur', 12.5);
  });

  it("keeps a tip that isn't a number in its field, says so, and sets nothing", async () => {
    const { screen, onMeta } = await renderDrawer();
    const card = screen.getByRole('textbox', { name: 'Card tip (EUR)' });
    await userEvent.fill(card, '1.234,56');
    await userEvent.tab();
    await expect.element(card).toHaveValue('1.234,56');
    await expect.element(card).toHaveAttribute('aria-invalid', 'true');
    await expect.element(card).toHaveAccessibleDescription('Type a number, such as 12.50.');
    await expect.element(screen.getByText('Type a number, such as 12.50.')).toBeVisible();
    expect(onMeta).not.toHaveBeenCalled();
  });

  it.each([
    ['Card tip (EUR)', 'Type a tip between 0 and 100 billion.'],
    ['Cash tip (EUR)', 'Type a tip between 0 and 100 billion.'],
    ['Receipt total before tip (EUR)', 'Type an amount between -100 billion and 100 billion.'],
    ['Bank charge', 'Type an amount between -100 billion and 100 billion.'],
  ])(
    'keeps an amount past the limit in the %s field, names the limit, and sets nothing',
    async (label, limit) => {
      // EUR's limit, and USD's, which the bank charge is in when the room names no display currency.
      const { screen, onMeta } = await renderDrawer();
      const field = screen.getByRole('textbox', { name: new RegExp(`^${RegExp.escape(label)}`) });
      await userEvent.fill(field, '100000000000,01');
      await userEvent.tab();
      await expect.element(field).toHaveValue('100000000000,01');
      await expect.element(field).toHaveAttribute('aria-invalid', 'true');
      await expect.element(field).toHaveAccessibleDescription(limit);
      await expect.element(screen.getByText(limit)).toBeVisible();
      expect(onMeta).not.toHaveBeenCalled();
    },
  );

  it('sets an amount typed at the limit', async () => {
    const { screen, onMeta } = await renderDrawer();
    await userEvent.fill(
      screen.getByRole('textbox', { name: 'Receipt total before tip (EUR)' }),
      '-100000000000',
    );
    await userEvent.tab();
    expect(onMeta).toHaveBeenCalledExactlyOnceWith('total', -100_000_000_000);
  });

  it.each(['Card tip (EUR)', 'Cash tip (EUR)'])(
    'sets the %s field to 0, typed or cleared',
    async (name) => {
      const { screen, onMeta } = await renderDrawer({ cardTipEur: 3, cashTipEur: 3 });
      const field = screen.getByRole('textbox', { name });
      await userEvent.fill(field, '0');
      await userEvent.tab();
      await userEvent.fill(field, '4');
      await userEvent.tab();
      await userEvent.clear(field);
      await userEvent.tab();
      const key = name.startsWith('Card') ? 'cardTipEur' : 'cashTipEur';
      expect(onMeta.mock.calls).toStrictEqual([
        [key, 0],
        [key, 4],
        [key, 0],
      ]);
    },
  );

  it.each([
    ['Card tip (EUR)', '-0,01'],
    ['Cash tip (EUR)', '-0.01'],
    ['Card tip (EUR)', '-100000000000,01'],
  ])(
    'keeps a negative tip in the %s field, %j, says a tip cannot be negative, and sets nothing',
    async (name, text) => {
      const message = "Type a tip of 0 or more; a tip can't be negative.";
      const { screen, onMeta } = await renderDrawer();
      const field = screen.getByRole('textbox', { name });
      await userEvent.fill(field, text);
      await userEvent.tab();
      await expect.element(field).toHaveValue(text);
      await expect.element(field).toHaveAttribute('aria-invalid', 'true');
      await expect.element(field).toHaveAccessibleDescription(message);
      await expect.element(screen.getByText(message)).toBeVisible();
      expect(onMeta).not.toHaveBeenCalled();
    },
  );

  it.each([
    ['JPY', '-1'],
    ['KWD', '-0.001'],
  ])('refuses a tip of minus one minor unit of %s, %j', async (currency, text) => {
    const { screen, onMeta } = await renderDrawer({ currency });
    const field = screen.getByRole('textbox', { name: `Cash tip (${currency})` });
    await userEvent.fill(field, text);
    await userEvent.tab();
    await expect
      .element(field)
      .toHaveAccessibleDescription("Type a tip of 0 or more; a tip can't be negative.");
    expect(onMeta).not.toHaveBeenCalled();
  });

  it('leaves a negative tip a peer stored out of its field, and shows it below, marked', async () => {
    const { screen } = await renderDrawer({ cashTipEur: -5 });
    const cash = screen.getByRole('textbox', { name: 'Cash tip (EUR)', exact: true });
    await expect.element(cash).toHaveValue('');
    await expect.element(cash).toHaveAccessibleDescription("-5 Can't read this amount");
  });

  it.each([
    ['JPY', '10000000000000', '10000000000001', 'Type a tip between 0 and 10 trillion.'],
    ['KWD', '10000000000', '10000000000.001', 'Type a tip between 0 and 10 billion.'],
  ])(
    "sets a tip at the limit of the receipt's currency, %s, and refuses one past it, naming it",
    async (currency, atLimit, pastLimit, limit) => {
      const { screen, onMeta } = await renderDrawer({ currency });
      const field = screen.getByRole('textbox', { name: `Card tip (${currency})` });
      await userEvent.fill(field, atLimit);
      await userEvent.tab();
      expect(onMeta).toHaveBeenCalledExactlyOnceWith('cardTipEur', Number(atLimit));
      await userEvent.fill(field, pastLimit);
      await userEvent.tab();
      await expect.element(field).toHaveAccessibleDescription(limit);
      expect(onMeta).toHaveBeenCalledOnce();
    },
  );

  it('sets a bank charge at the limit of the display currency it is in, and refuses one past it', async () => {
    const limit = 'Type an amount between -10 trillion and 10 trillion.';
    const { screen, onMeta } = await renderDrawer({ displayCurrency: 'JPY', rate: 160 });
    const field = screen.getByRole('textbox', { name: /^Bank charge/ });
    await userEvent.fill(field, '10000000000000');
    await userEvent.tab();
    expect(onMeta).toHaveBeenCalledExactlyOnceWith('bankUsd', 10_000_000_000_000);
    await userEvent.fill(field, '10000000000001');
    await userEvent.tab();
    await expect.element(field).toHaveAccessibleDescription(limit);
    expect(onMeta).toHaveBeenCalledOnce();
  });

  it("leaves a card tip that isn't an amount out of its field, and shows it below, marked", async () => {
    const { screen } = await renderDrawer({ cardTipEur: '12,50' });
    const card = screen.getByRole('textbox', { name: 'Card tip (EUR)', exact: true });
    await expect.element(card).toHaveValue('');
    await expect.element(card).toHaveAccessibleDescription("12,50 Can't read this amount");
    await expect.element(screen.getByText('12,50', { exact: true })).toBeVisible();
  });

  it.each([
    ['Card tip (EUR)', { cardTipEur: '12,50' }],
    ['Bank charge (display currency)', { bankUsd: 'twelve' }],
  ])(
    "sets nothing when you pass through the %s field, keeping an amount that isn't one",
    async (name, details) => {
      const { screen, onMeta } = await renderDrawer(details);
      await userEvent.click(screen.getByRole('textbox', { name, exact: true }));
      await userEvent.tab();
      expect(onMeta).not.toHaveBeenCalled();
    },
  );

  it('sets nothing when you pass through a field without changing its amount', async () => {
    const { screen, onMeta } = await renderDrawer();
    await userEvent.click(screen.getByRole('textbox', { name: 'Card tip (EUR)' }));
    await userEvent.tab();
    expect(onMeta).not.toHaveBeenCalled();
  });

  it('shows a bank charge there is, with the decimals of USD when the room names no display currency', async () => {
    const { screen } = await renderDrawer({ bankUsd: 12.4 });
    await expect
      .element(screen.getByRole('textbox', { name: 'Bank charge (display currency)' }))
      .toHaveValue('12.40');
  });

  it("shows a bank charge with its display currency's decimals", async () => {
    const { screen } = await renderDrawer({ bankUsd: 1250, displayCurrency: 'JPY' });
    await expect
      .element(screen.getByRole('textbox', { name: 'Bank charge (display currency)' }))
      .toHaveValue('1250');
  });

  it('shows a bank charge with the decimals of USD when the display currency is the receipt currency', async () => {
    const { screen } = await renderDrawer({
      currency: 'JPY',
      displayCurrency: 'JPY',
      bankUsd: 12.4,
    });
    await expect
      .element(screen.getByRole('textbox', { name: 'Bank charge (display currency)' }))
      .toHaveValue('12.40');
  });

  it("shows the tips with the receipt currency's decimals", async () => {
    const { screen } = await renderDrawer({ currency: 'JPY', cardTipEur: 500 });
    await expect
      .element(screen.getByRole('textbox', { name: 'Card tip (JPY)' }))
      .toHaveValue('500');
  });
});

describe('EditReceiptDrawer: the receipt total', () => {
  const TOTAL = 'Receipt total before tip (EUR)';

  it("shows the total with the receipt currency's decimals, on the decimal keyboard", async () => {
    const { screen } = await renderDrawer({ total: 42.5 });
    const total = screen.getByRole('textbox', { name: TOTAL });
    await expect.element(total).toHaveValue('42.50');
    await expect.element(total).toHaveAttribute('inputmode', 'decimal');
  });

  it('leaves the total empty for a room that has none, and sets it to the amount you type', async () => {
    const { screen, onMeta } = await renderDrawer();
    const total = screen.getByRole('textbox', { name: TOTAL });
    await expect.element(total).toHaveValue('');
    await userEvent.fill(total, '38,40');
    await userEvent.tab();
    expect(onMeta).toHaveBeenCalledExactlyOnceWith('total', 38.4);
  });

  it('shows a total of 0, and sets it to 0 when you type 0', async () => {
    const { screen, onMeta } = await renderDrawer({ total: 12 });
    const total = screen.getByRole('textbox', { name: TOTAL });
    await userEvent.fill(total, '0');
    await userEvent.tab();
    expect(onMeta).toHaveBeenCalledExactlyOnceWith('total', 0);
  });

  it('sets no total when you clear its field', async () => {
    const { screen, onMeta } = await renderDrawer({ total: 12 });
    await userEvent.clear(screen.getByRole('textbox', { name: TOTAL }));
    await userEvent.tab();
    expect(onMeta).toHaveBeenCalledExactlyOnceWith('total', null);
  });

  it("keeps a total that isn't a number in its field, says so, and sets nothing", async () => {
    const { screen, onMeta } = await renderDrawer();
    const total = screen.getByRole('textbox', { name: TOTAL });
    await userEvent.fill(total, 'forty');
    await userEvent.tab();
    await expect.element(total).toHaveValue('forty');
    await expect.element(total).toHaveAccessibleDescription('Type a number, such as 12.50.');
    expect(onMeta).not.toHaveBeenCalled();
  });

  it("leaves a total that isn't an amount out of its field, and shows it below, marked", async () => {
    const { screen } = await renderDrawer({ total: 'forty' });
    const total = screen.getByRole('textbox', { name: TOTAL, exact: true });
    await expect.element(total).toHaveValue('');
    await expect.element(total).toHaveAccessibleDescription("forty Can't read this amount");
  });
});

describe('EditReceiptDrawer: converting shares', () => {
  it('converts to nothing at first, and asks for no rate', async () => {
    const { screen } = await renderDrawer();
    await expect
      .element(screen.getByRole('combobox', { name: 'Show what everyone owes in (optional)' }))
      .toHaveDisplayValue('None');
    await expect.element(screen.getByRole('textbox', { name: /^Rate/ })).not.toBeInTheDocument();
    await expect.element(screen.getByRole('button', { name: 'Refresh' })).not.toBeInTheDocument();
  });

  it('asks for no rate when the display currency is the receipt currency', async () => {
    const { screen } = await renderDrawer({ displayCurrency: 'EUR', rate: 1.08 });
    await expect
      .element(screen.getByRole('combobox', { name: 'Show what everyone owes in (optional)' }))
      .toHaveValue('EUR');
    await expect.element(screen.getByRole('textbox', { name: /^Rate/ })).not.toBeInTheDocument();
    await expect.element(screen.getByRole('button', { name: 'Refresh' })).not.toBeInTheDocument();
  });

  it('converts to the currency you choose, which is never the receipt currency', async () => {
    const { screen, onDisplayCurrency, onRefreshRate } = await renderDrawer();
    const convert = screen.getByRole('combobox', { name: 'Show what everyone owes in (optional)' });
    await expect
      .element(convert.getByRole('option', { name: 'USD — US Dollar' }))
      .toBeInTheDocument();
    await expect
      .element(convert.getByRole('option', { name: 'EUR — Euro' }))
      .not.toBeInTheDocument();
    await userEvent.selectOptions(convert, 'USD');
    expect(onDisplayCurrency).toHaveBeenCalledExactlyOnceWith('USD');
    expect(onRefreshRate).not.toHaveBeenCalled();
  });

  it('shows the rate and the day it was looked up, and sets the rate you type', async () => {
    const { screen, onRate } = await renderDrawer(inDollars);
    const rate = screen.getByRole('textbox', { name: /^Rate \(1 EUR = \? USD\) · 2026-03-06/ });
    await expect.element(rate).toHaveValue('1.08');
    await userEvent.fill(rate, '1.1');
    await userEvent.tab();
    expect(onRate).toHaveBeenLastCalledWith(1.1);
  });

  it('converts to nothing when you choose None', async () => {
    const { screen, onDisplayCurrency } = await renderDrawer(inDollars);
    await userEvent.selectOptions(
      screen.getByRole('combobox', { name: 'Show what everyone owes in (optional)' }),
      'None',
    );
    expect(onDisplayCurrency).toHaveBeenCalledExactlyOnceWith(null);
  });

  it('sets no rate when you clear the rate field', async () => {
    const { screen, onRate } = await renderDrawer(inDollars);
    await userEvent.clear(screen.getByRole('textbox', { name: /^Rate/ }));
    await userEvent.tab();
    expect(onRate).toHaveBeenLastCalledWith(null);
  });

  it('sets no rate when you type a rate of 0', async () => {
    const { screen, onRate } = await renderDrawer(inDollars);
    await userEvent.fill(screen.getByRole('textbox', { name: /^Rate/ }), '0');
    await userEvent.tab();
    expect(onRate).toHaveBeenLastCalledWith(null);
  });

  it("keeps a rate that isn't above 0 in its field, says so, and sets nothing", async () => {
    const { screen, onRate } = await renderDrawer(inDollars);
    const rate = screen.getByRole('textbox', { name: /^Rate/ });
    await userEvent.fill(rate, '-1');
    await userEvent.tab();
    await expect.element(rate).toHaveValue('-1');
    await expect.element(rate).toHaveAttribute('aria-invalid', 'true');
    await expect.element(rate).toHaveAccessibleDescription('Type a number, such as 12.50.');
    expect(onRate).not.toHaveBeenCalled();
  });

  it('keeps a rate past the limit in its field, names the limit, and sets nothing', async () => {
    const { screen, onRate } = await renderDrawer(inDollars);
    const rate = screen.getByRole('textbox', { name: /^Rate/ });
    await userEvent.fill(rate, '1000000001');
    await userEvent.tab();
    await expect.element(rate).toHaveValue('1000000001');
    await expect.element(rate).toHaveAttribute('aria-invalid', 'true');
    await expect.element(rate).toHaveAccessibleDescription('Type a rate of at most 1 billion.');
    await expect.element(screen.getByText('Type a rate of at most 1 billion.')).toBeVisible();
    expect(onRate).not.toHaveBeenCalled();
  });

  it('sets a rate typed at the limit', async () => {
    const { screen, onRate } = await renderDrawer(inDollars);
    await userEvent.fill(screen.getByRole('textbox', { name: /^Rate/ }), '1000000000');
    await userEvent.tab();
    expect(onRate).toHaveBeenCalledExactlyOnceWith(1_000_000_000);
  });

  it('sets no rate when you pass through the rate field without changing it', async () => {
    const { screen, onRate } = await renderDrawer({ ...inDollars, rateDate: '6th of March' });
    await userEvent.click(screen.getByRole('textbox', { name: /^Rate/ }));
    await userEvent.tab();
    expect(onRate).not.toHaveBeenCalled();
  });

  it("says a rate's date can't be read beside its field, keeping the note out of its name", async () => {
    const { screen } = await renderDrawer({ ...inDollars, rateDate: '6th of March' });
    const rate = screen.getByRole('textbox', { name: /^Rate/ });
    await expect.element(rate).toHaveAccessibleName('Rate (1 EUR = ? USD) · 6th of March');
    await expect.element(screen.getByText("Can't read this date")).toBeVisible();
    await expect.element(rate).toHaveAccessibleDescription(/Can't read this date$/);
  });

  it('says a refresh failed, and which day the rate shown is from', async () => {
    const { screen } = await renderDrawer(inDollars, failed);
    await expect
      .element(screen.getByText("Couldn't refresh – showing the rate from 2026-03-06."))
      .toBeVisible();
  });

  it('says a refresh failed, and keeps the rate it has, when that rate has no day', async () => {
    const { screen } = await renderDrawer({ ...inDollars, rateDate: '' }, failed);
    await expect
      .element(screen.getByText("Couldn't refresh – showing the rate you have."))
      .toBeVisible();
  });

  it('asks for a rate when a refresh failed and there is none', async () => {
    const { screen } = await renderDrawer({ displayCurrency: 'USD' }, failed);
    await expect
      .element(screen.getByText("Couldn't get a rate. Type one, or refresh when you're online."))
      .toBeVisible();
  });

  it('describes the rate field with a failed refresh, which stays out of its name', async () => {
    const { screen } = await renderDrawer(inDollars, failed);
    const rate = screen.getByRole('textbox', { name: /^Rate \(1 EUR = \? USD\)/ });
    await expect
      .element(rate)
      .toHaveAccessibleDescription("Couldn't refresh – showing the rate from 2026-03-06.");
    await expect.element(rate).not.toHaveAccessibleName(/Couldn't refresh/);
  });

  it('says nothing of refreshing while the last refresh worked', async () => {
    const { screen } = await renderDrawer(inDollars);
    await expect.element(screen.getByText(/Couldn't refresh/)).not.toBeInTheDocument();
  });

  it('leaves the rate empty, with no day, until there is one', async () => {
    const { screen } = await renderDrawer({ displayCurrency: 'USD' });
    const rate = screen.getByRole('textbox', { name: /^Rate \(1 EUR = \? USD\)/ });
    await expect.element(rate).toHaveValue('');
    await expect.element(screen.getByText(/·/)).not.toBeInTheDocument();
  });

  it('looks the rate up again when you press refresh', async () => {
    const { screen, onRefreshRate, onDisplayCurrency } = await renderDrawer(inDollars);
    await userEvent.click(screen.getByRole('button', { name: 'Refresh' }));
    expect(onRefreshRate).toHaveBeenCalledExactlyOnceWith();
    expect(onDisplayCurrency).not.toHaveBeenCalled();
  });
});

describe('EditReceiptDrawer: while a refresh is out, and once it ends', () => {
  // 14:05 UTC on 30 November 2026, shown in en-US, in UTC, unless a test names another place.
  const checkedAt = Temporal.Instant.from('2026-11-30T14:05Z').epochMilliseconds;
  const rateName = 'Rate (1 EUR = ? USD) · 2026-03-06';

  it('keeps the button focusable but unavailable, and says it is refreshing', async () => {
    const { screen } = await renderDrawer(inDollars, { status: 'refreshing', checkedAt: null });
    const button = screen.getByRole('button', { name: 'Refreshing…' });
    await expect.element(button).toHaveAttribute('aria-disabled', 'true');
    await expect.element(button).not.toHaveAttribute('disabled');
    await expect.element(button).not.toHaveAttribute('aria-busy');
    const rate = screen.getByRole('textbox', { name: /^Rate/ });
    await expect.element(rate).toHaveAccessibleDescription('Refreshing the rate…');
    await expect.element(rate).toHaveAccessibleName(rateName);
  });

  it('ignores a press while refreshing', async () => {
    const { screen, onRefreshRate, onRate } = await renderDrawer(inDollars, {
      status: 'refreshing',
      checkedAt: null,
    });
    await userEvent.click(screen.getByRole('textbox', { name: /^Rate/ }));
    await userEvent.tab();
    await expect.element(screen.getByRole('button', { name: 'Refreshing…' })).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    expect(onRefreshRate).not.toHaveBeenCalled();
    expect(onRate).not.toHaveBeenCalled();
  });

  it('offers to refresh, with nothing to say, until a refresh is asked for', async () => {
    const { screen } = await renderDrawer(inDollars);
    await expect
      .element(screen.getByRole('button', { name: 'Refresh' }))
      .not.toHaveAttribute('aria-disabled');
    const rate = screen.getByRole('textbox', { name: /^Rate/ });
    await expect.element(rate).toHaveAccessibleDescription('');
    await expect.element(rate).toHaveAccessibleName(rateName);
    await expect.element(screen.getByText(/Checked/)).not.toBeInTheDocument();
  });

  it.each([
    ['updated', 'Rate updated'],
    ['unchanged', 'Rate unchanged'],
  ] as const)('says the rate is %s, politely, and when it was checked', async (status, message) => {
    const { screen } = await renderDrawer(inDollars, { status, checkedAt });
    await expect.element(screen.getByText(message)).toHaveAttribute('aria-live', 'polite');
    await expect.element(screen.getByText('Checked 2:05 PM')).toBeVisible();
    const rate = screen.getByRole('textbox', { name: /^Rate/ });
    await expect.element(rate).toHaveAccessibleDescription(`${message} Checked 2:05 PM`);
    await expect.element(rate).toHaveAccessibleName(rateName);
    await expect
      .element(screen.getByRole('button', { name: 'Refresh' }))
      .not.toHaveAttribute('aria-disabled');
  });

  it("shows when the rate was checked in the viewer's locale and time zone", async () => {
    const { screen } = await renderDrawer(
      inDollars,
      { status: 'updated', checkedAt },
      { locale: 'de-DE', timeZone: 'Europe/Rome' },
    );
    await expect.element(screen.getByText('Checked 15:05')).toBeVisible();
  });

  it('keeps the checked time while another refresh is out', async () => {
    const { screen } = await renderDrawer(inDollars, { status: 'refreshing', checkedAt });
    await expect.element(screen.getByText('Checked 2:05 PM')).toBeVisible();
    const rate = screen.getByRole('textbox', { name: /^Rate/ });
    await expect.element(rate).toHaveAccessibleDescription('Refreshing the rate… Checked 2:05 PM');
    await expect.element(rate).toHaveAccessibleName(rateName);
  });

  it('keeps the checked time beside a later refresh that failed', async () => {
    const { screen } = await renderDrawer(inDollars, { status: 'failed', checkedAt });
    await expect.element(screen.getByText('Checked 2:05 PM')).toBeVisible();
    await expect
      .element(screen.getByText("Couldn't refresh – showing the rate from 2026-03-06."))
      .toBeVisible();
    await expect
      .element(screen.getByRole('textbox', { name: /^Rate/ }))
      .toHaveAccessibleDescription(
        "Couldn't refresh – showing the rate from 2026-03-06. Checked 2:05 PM",
      );
  });

  it('shows no checked time when no refresh of this rate has worked', async () => {
    const { screen } = await renderDrawer(inDollars, failed);
    await expect.element(screen.getByText(/Checked/)).not.toBeInTheDocument();
  });
});

describe('EditReceiptDrawer: adding an item', () => {
  it('adds the item you describe, trimmed, and clears the fields', async () => {
    const { screen, onAddItem } = await renderDrawer();
    const name = screen.getByRole('textbox', { name: 'New item name' });
    const english = screen.getByRole('textbox', { name: 'English translation' });
    const price = screen.getByRole('textbox', { name: 'New item price' });
    await userEvent.fill(name, '  Cacio e pepe ');
    await userEvent.fill(english, ' Cheese and pepper pasta ');
    await userEvent.fill(price, '14.5');
    await userEvent.click(screen.getByRole('button', { name: 'Add' }));
    expect(onAddItem).toHaveBeenCalledExactlyOnceWith(
      'Cacio e pepe',
      'Cheese and pepper pasta',
      14.5,
    );
    await expect.element(name).toHaveValue('');
    await expect.element(english).toHaveValue('');
    await expect.element(price).toHaveValue('');
  });

  it('adds an item with no price at nothing', async () => {
    const { screen, onAddItem } = await renderDrawer();
    await userEvent.fill(screen.getByRole('textbox', { name: 'New item name' }), 'Bread');
    await userEvent.keyboard('{Enter}');
    expect(onAddItem).toHaveBeenCalledExactlyOnceWith('Bread', '', 0);
  });

  it('adds an item with a price typed with a decimal comma at its number', async () => {
    const { screen, onAddItem } = await renderDrawer();
    await userEvent.fill(screen.getByRole('textbox', { name: 'New item name' }), 'Bread');
    await userEvent.fill(screen.getByRole('textbox', { name: 'New item price' }), '2,50');
    await userEvent.click(screen.getByRole('button', { name: 'Add' }));
    expect(onAddItem).toHaveBeenCalledExactlyOnceWith('Bread', '', 2.5);
  });

  it("adds nothing when the price isn't a number, says so, and keeps what you typed", async () => {
    const { screen, onAddItem } = await renderDrawer();
    const name = screen.getByRole('textbox', { name: 'New item name' });
    const price = screen.getByRole('textbox', { name: 'New item price' });
    await userEvent.fill(name, 'Bread');
    await userEvent.fill(price, 'two');
    await userEvent.click(screen.getByRole('button', { name: 'Add' }));
    expect(onAddItem).not.toHaveBeenCalled();
    await expect.element(name).toHaveValue('Bread');
    await expect.element(price).toHaveValue('two');
    await expect.element(price).toHaveAttribute('aria-invalid', 'true');
    await expect.element(price).toHaveAccessibleDescription('Type a number, such as 12.50.');
  });

  it('adds nothing when the price is past the limit, names the limit, and keeps what you typed', async () => {
    const limit = 'Type an amount between -100 billion and 100 billion.';
    const { screen, onAddItem } = await renderDrawer();
    const price = screen.getByRole('textbox', { name: 'New item price' });
    await userEvent.fill(screen.getByRole('textbox', { name: 'New item name' }), 'Bread');
    await userEvent.fill(price, '200000000000');
    await userEvent.click(screen.getByRole('button', { name: 'Add' }));
    expect(onAddItem).not.toHaveBeenCalled();
    await expect.element(price).toHaveValue('200000000000');
    await expect.element(price).toHaveAttribute('aria-invalid', 'true');
    await expect.element(price).toHaveAccessibleDescription(limit);
    await expect.element(screen.getByText(limit)).toBeVisible();
  });

  it.each([
    [
      'JPY',
      '10000000000000',
      '10000000000001',
      'Type an amount between -10 trillion and 10 trillion.',
    ],
    ['KWD', '10000000000', '10000000000.001', 'Type an amount between -10 billion and 10 billion.'],
  ])(
    "adds an item priced at the limit of the receipt's currency, %s, and refuses one past it, naming it",
    async (currency, atLimit, pastLimit, limit) => {
      const { screen, onAddItem } = await renderDrawer({ currency });
      const name = screen.getByRole('textbox', { name: 'New item name' });
      const price = screen.getByRole('textbox', { name: 'New item price' });
      await userEvent.fill(name, 'Banquet');
      await userEvent.fill(price, atLimit);
      await userEvent.click(screen.getByRole('button', { name: 'Add' }));
      expect(onAddItem).toHaveBeenCalledExactlyOnceWith('Banquet', '', Number(atLimit));
      await userEvent.fill(name, 'Banquet');
      await userEvent.fill(price, pastLimit);
      await userEvent.click(screen.getByRole('button', { name: 'Add' }));
      expect(onAddItem).toHaveBeenCalledOnce();
      await expect.element(price).toHaveValue(pastLimit);
      await expect.element(price).toHaveAccessibleDescription(limit);
    },
  );

  it('stops saying the price is no number once you change it', async () => {
    const { screen } = await renderDrawer();
    const price = screen.getByRole('textbox', { name: 'New item price' });
    await userEvent.fill(screen.getByRole('textbox', { name: 'New item name' }), 'Bread');
    await userEvent.fill(price, 'two');
    await userEvent.click(screen.getByRole('button', { name: 'Add' }));
    await expect.element(screen.getByText('Type a number, such as 12.50.')).toBeVisible();
    await userEvent.type(price, '{Backspace}');
    await expect.element(screen.getByText('Type a number, such as 12.50.')).not.toBeInTheDocument();
    await expect.element(price).not.toHaveAttribute('aria-invalid');
    await expect.element(price).toHaveAccessibleDescription('');
  });

  it('adds nothing when the name is blank, and keeps what you typed', async () => {
    const { screen, onAddItem } = await renderDrawer();
    const name = screen.getByRole('textbox', { name: 'New item name' });
    await userEvent.fill(name, '   ');
    await userEvent.fill(screen.getByRole('textbox', { name: 'New item price' }), '3');
    await userEvent.click(screen.getByRole('button', { name: 'Add' }));
    expect(onAddItem).not.toHaveBeenCalled();
    await expect.element(name).toHaveValue('   ');
  });
});
