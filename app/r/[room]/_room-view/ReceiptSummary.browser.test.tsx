import { describe, expect, it, vi } from 'vitest';
import { defaultCurrencyCode } from '@/domain/money/currency';
import { userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import {
  type RoomMeta,
  type RoomSnapshot,
  itemIdSchema,
  receiptItemFieldsSchema,
  roomMetaSchema,
} from '@/domain/receipt/roomSnapshot';
import { EMPTY_SNAPSHOT } from '@/sync/receiptStore';
import { ReceiptSummary } from './ReceiptSummary';
import { fakeViewerLocale } from './viewerLocale.testing';

// €15.50 of items and a €2 card tip: €17.50 on the card. Its details are written as the room
// stores them, and `details` adds to them.
function receiptWith(
  details: Partial<Readonly<Record<keyof RoomMeta, unknown>>> = {},
): RoomSnapshot {
  return {
    ...EMPTY_SNAPSHOT,
    ...roomMetaSchema.parse({
      title: 'Trattoria Da Enzo',
      currency: 'EUR',
      cardTipEur: 2,
      ...details,
    }),
    items: [
      {
        id: itemIdSchema.parse('item-0'),
        ...receiptItemFieldsSchema(defaultCurrencyCode).parse({
          name: 'Pizza',
          en: '',
          eur: 10,
          order: 0,
        }),
        claims: {},
      },
      {
        id: itemIdSchema.parse('item-1'),
        ...receiptItemFieldsSchema(defaultCurrencyCode).parse({
          name: 'Wine',
          en: '',
          eur: 5.5,
          order: 1,
        }),
        claims: {},
      },
    ],
  };
}

const receipt = receiptWith();

async function renderSummary(snapshot: RoomSnapshot, locale = 'en-US') {
  const onCopySummary = vi.fn();
  const screen = await render(
    <ReceiptSummary snapshot={snapshot} onCopySummary={onCopySummary} />,
    { wrapper: fakeViewerLocale({ locale }).wrapper },
  );
  // Each line of the summary, its term and its value as a person reads them.
  async function expectRow(term: string, value: string) {
    await expect
      .element(screen.getByRole('term').and(screen.getByText(term, { exact: true })))
      .toBeVisible();
    await expect
      .element(screen.getByRole('definition').and(screen.getByText(value, { exact: true })))
      .toBeVisible();
  }
  return { screen, expectRow, onCopySummary };
}

describe('ReceiptSummary: the printed total', () => {
  it('shows no total, and no notice, for a room that has none', async () => {
    const { screen } = await renderSummary(receipt);
    await expect.element(screen.getByText('Receipt total')).not.toBeInTheDocument();
    await expect.element(screen.getByRole('status')).toBeEmptyDOMElement();
  });

  it('shows the total, with no notice, when the items add up to it', async () => {
    const { screen } = await renderSummary(receiptWith({ total: 15.5 }));
    await expect
      .element(screen.getByRole('term').and(screen.getByText('Receipt total', { exact: true })))
      .toBeVisible();
    // The items subtotal and the total are both €15.50.
    await expect
      .element(screen.getByRole('definition').and(screen.getByText('€15.50', { exact: true })))
      .toHaveLength(2);
    await expect.element(screen.getByRole('status')).toBeEmptyDOMElement();
  });

  it('shows the total, with no notice, when the items are one minor unit from it', async () => {
    const { screen, expectRow } = await renderSummary(receiptWith({ total: 15.51 }));
    await expectRow('Receipt total', '€15.51');
    await expect.element(screen.getByRole('status')).toBeEmptyDOMElement();
  });

  it('says what the items add up to when they no longer add up to the total', async () => {
    const { screen, expectRow } = await renderSummary(receiptWith({ total: 17 }));
    await expectRow('Receipt total', '€17.00');
    await expect
      .element(screen.getByRole('status'))
      .toHaveTextContent('Items add up to €15.50; receipt total is €17.00.');
  });

  it('announces the notice in a region that is there before the items stop adding up', async () => {
    const screen = await render(
      <ReceiptSummary snapshot={receiptWith({ total: 15.5 })} onCopySummary={vi.fn()} />,
      { wrapper: fakeViewerLocale().wrapper },
    );
    const status = screen.getByRole('status');
    await expect.element(status).toHaveAttribute('aria-live', 'polite');
    await expect.element(status).toBeEmptyDOMElement();
    await screen.rerender(
      <ReceiptSummary snapshot={receiptWith({ total: 17 })} onCopySummary={vi.fn()} />,
    );
    await expect
      .element(status)
      .toHaveTextContent('Items add up to €15.50; receipt total is €17.00.');
  });

  it("shows a total that isn't an amount as written, marked, with no notice", async () => {
    const { screen } = await renderSummary(receiptWith({ total: 'seventeen' }));
    await expect
      .element(screen.getByRole('definition').and(screen.getByText(/^seventeen/)))
      .toHaveTextContent("seventeen Can't read this amount");
    await expect.element(screen.getByRole('status')).toBeEmptyDOMElement();
  });

  it('compares the items with a total of 0', async () => {
    const { screen } = await renderSummary(receiptWith({ total: 0 }));
    await expect
      .element(screen.getByRole('status'))
      .toHaveTextContent('Items add up to €15.50; receipt total is €0.00.');
  });
});

describe('ReceiptSummary', () => {
  it('names the receipt and gives its currency, items subtotal and card total', async () => {
    const { screen, expectRow } = await renderSummary(receipt);
    await expect.element(screen.getByRole('heading', { name: 'Trattoria Da Enzo' })).toBeVisible();
    await expectRow('Currency', 'EUR');
    await expectRow('Items subtotal', '€15.50');
    await expectRow('Card total', '€17.50');
  });

  it('copies the summary from its button', async () => {
    const { screen, onCopySummary } = await renderSummary(receipt);
    await userEvent.click(screen.getByRole('button', { name: 'Copy summary' }));
    expect(onCopySummary).toHaveBeenCalledOnce();
  });

  it('gives no rate while the receipt is shown in its own currency', async () => {
    const { screen } = await renderSummary(receipt);
    await expect.element(screen.getByText('Exchange rate')).not.toBeInTheDocument();
    await expect.element(screen.getByText('Bank charge')).not.toBeInTheDocument();
  });

  it("gives the bank's charge, and the rate it works out to, with no date", async () => {
    const { expectRow } = await renderSummary(
      receiptWith({ bankUsd: 19.25, rateDate: '2026-11-20' }),
    );
    await expectRow('Bank charge', '$19.25');
    await expectRow('Exchange rate', '1.1000 USD / EUR');
  });

  it("gives a bank charge as written, and says it can't be read, when it isn't an amount", async () => {
    const { screen } = await renderSummary(
      receiptWith({ displayCurrency: 'USD', rate: 1.08, bankUsd: '19,25' }),
    );
    const charge = screen.getByRole('definition').filter({ hasText: '19,25' });
    await expect.element(charge).toHaveTextContent("19,25 Can't read this amount");
    await expect.element(charge.getByText("Can't read this amount")).toBeVisible();
  });

  it('gives the fetched rate with its date when the bank charged nothing', async () => {
    const { screen, expectRow } = await renderSummary(
      receiptWith({ displayCurrency: 'USD', rate: 1.08, rateDate: '2026-11-20' }),
    );
    await expectRow('Exchange rate (2026-11-20)', '1.0800 USD / EUR');
    await expect.element(screen.getByText('Bank charge')).not.toBeInTheDocument();
    await expect.element(screen.getByText("Can't read this date")).not.toBeInTheDocument();
  });

  it("writes the rate in the viewer's number format, with grouping", async () => {
    const { expectRow } = await renderSummary(
      receiptWith({ displayCurrency: 'KRW', rate: 1450.5, rateDate: '2026-11-20' }),
    );
    await expectRow('Exchange rate (2026-11-20)', '1,450.5000 KRW / EUR');
  });

  it("writes the totals, the notice and the rate in the viewer's locale", async () => {
    const { screen, expectRow } = await renderSummary(
      receiptWith({ total: 17, displayCurrency: 'USD', rate: 1.08, rateDate: '2026-03-06' }),
      'de-DE',
    );
    await expectRow('Items subtotal', '15,50\u00a0€');
    await expectRow('Receipt total', '17,00\u00a0€');
    await expectRow('Exchange rate (2026-03-06)', '1,0800 USD / EUR');
    await expect
      .element(screen.getByRole('status'))
      // toHaveTextContent reads each run of whitespace, the no-break space included, as one space.
      .toHaveTextContent('Items add up to 15,50 €; receipt total is 17,00 €.');
  });

  it.each([
    [
      'card',
      { cardTipEur: 'two euros' },
      [
        ['Currency', 'EUR'],
        ['Items subtotal', '€15.50'],
        ['Card tip', "two euros Can't read this amount"],
        ['Card total', '€15.50'],
      ],
    ],
    [
      'cash',
      { cashTipEur: '2,00' },
      [
        ['Currency', 'EUR'],
        ['Items subtotal', '€15.50'],
        ['Card total', '€17.50'],
        ['Cash tip', "2,00 Can't read this amount"],
      ],
    ],
  ] as const)(
    "gives a %s tip as written, says it can't be read, and counts it as 0 in the card total",
    async (_, details, rows) => {
      const { screen } = await renderSummary(receiptWith(details));
      await expect.element(screen.getByText("Can't read this amount")).toBeVisible();
      const terms = screen.getByRole('term').elements();
      const definitions = screen.getByRole('definition').elements();
      expect(terms.map((term, row) => [term.textContent, definitions[row]?.textContent])).toEqual(
        rows,
      );
    },
  );

  it('gives no tip of its own when both tips are amounts', async () => {
    const { screen } = await renderSummary(receiptWith({ cashTipEur: 4 }));
    await expect.element(screen.getByText('Card tip')).not.toBeInTheDocument();
    await expect.element(screen.getByText('Cash tip')).not.toBeInTheDocument();
  });

  it("gives a fetched rate's date as written, and says it can't be read, when it isn't a date", async () => {
    const { screen } = await renderSummary(
      receiptWith({ displayCurrency: 'USD', rate: 1.08, rateDate: '20th of November' }),
    );
    const term = screen.getByRole('term').filter({ hasText: 'Exchange rate' });
    await expect
      .element(term)
      .toHaveTextContent("Exchange rate (20th of November) Can't read this date");
    await expect.element(term.getByText("Can't read this date")).toBeVisible();
    await expect
      .element(screen.getByRole('definition').and(screen.getByText('1.0800 USD / EUR')))
      .toBeVisible();
  });
});
