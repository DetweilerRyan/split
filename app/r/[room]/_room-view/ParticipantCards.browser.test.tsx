import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-react';
import { page, type Locator } from 'vitest/browser';

import { fakePageRest } from '@/components/ui/page-rest/pageRest.testing';
import { defaultCurrencyCode } from '@/domain/money/currency';
import {
  type RoomMeta,
  type RoomSnapshot,
  itemIdSchema,
  receiptItemFieldsSchema,
  roomMetaSchema,
} from '@/domain/receipt/roomSnapshot';
import { personIdFor, storedDetails } from '@/domain/receipt/roomSnapshot.testing';

import { ParticipantCards } from './ParticipantCards';
import { fakeViewerLocale } from './viewerLocale.testing';

const ryan = personIdFor('ryan');
const jameson = personIdFor('jameson');

// Ryan ate €100 and Jameson €37 of a €140 card payment (€3 card tip) with a €10 cash tip, and the
// bank charged $154: €1 = $1.1. Tips split by what each person ate. Its details are written by the
// names the room reads them by, and `details` changes them.
function dinnerWith(
  details: Partial<Readonly<Record<keyof RoomMeta, unknown>>> = {},
): RoomSnapshot {
  return {
    ...roomMetaSchema.parse(
      storedDetails({
        title: 'Dinner',
        address: '',
        phone: '',
        website: '',
        purchasedAt: '',
        mealType: '',
        cardTipEur: 3,
        cashTipEur: 10,
        bankUsd: 154,
        currency: 'EUR',
        displayCurrency: 'USD',
        rate: 0,
        rateDate: '',
        ...details,
      }),
    ),
    participants: [
      { id: ryan, name: 'Ryan', number: null, colorIdx: 0 },
      { id: jameson, name: 'Jameson', number: null, colorIdx: 1 },
    ],
    items: [
      {
        id: itemIdSchema.parse('item-0'),
        ...receiptItemFieldsSchema(defaultCurrencyCode).parse({
          name: 'Meal A',
          en: '',
          eur: 100,
        }),
        claims: { [ryan]: true },
      },
      {
        id: itemIdSchema.parse('item-1'),
        ...receiptItemFieldsSchema(defaultCurrencyCode).parse({
          name: 'Meal B',
          en: '',
          eur: 37,
        }),
        claims: { [jameson]: true },
      },
    ],
    copy: 'current',
    whoIsHere: { status: 'online', here: [] },
  };
}

const dinner = dinnerWith();

async function renderCards(snapshot: RoomSnapshot, locale = 'en-US') {
  const pageRest = fakePageRest();
  const screen = await render(<ParticipantCards snapshot={snapshot} />, {
    wrapper: fakeViewerLocale({ locale, within: pageRest.wrapper }).wrapper,
  });
  const region = screen.getByRole('region', { name: 'Per-person totals' });
  function card(name: string) {
    return region.getByRole('article').filter({ has: page.getByRole('heading', { name }) });
  }
  return {
    region,
    card,
    pageRest,
    show: (next: RoomSnapshot) => screen.rerender(<ParticipantCards snapshot={next} />),
  };
}

/** Each line a person reads on a card, as written. */
async function expectLines(card: Locator, lines: readonly string[]) {
  for (const line of lines) {
    await expect.element(card.getByText(line, { exact: true })).toBeVisible();
  }
}

describe('ParticipantCards', () => {
  it('shows what each person ate and owes, in the bank’s currency and the receipt’s', async () => {
    const { region, card } = await renderCards(dinner);
    await expectLines(card('Ryan'), ['Items €100.00 · tips €9.49', '$120.44', '€109.49']);
    await expectLines(card('Jameson'), ['Items €37.00 · tips €3.51', '$44.56', '€40.51']);
    await expect
      .element(region.getByText('Rate: 1 EUR = 1.1000 USD · based on bank charge'))
      .toBeVisible();
  });

  it('splits a shared item evenly between the people who claimed it', async () => {
    const plain = dinnerWith({ cardTipEur: 0, cashTipEur: 0, bankUsd: 0, displayCurrency: '' });
    const shared = {
      ...plain,
      items: plain.items.map((item) =>
        item.name === 'Meal B' ? { ...item, claims: { [ryan]: true, [jameson]: true } } : item,
      ),
    };
    const { card } = await renderCards(shared);
    await expect
      .element(card('Ryan').getByText(/^Items/))
      .toHaveTextContent('Items €118.50 · tips €0.00');
    await expect
      .element(card('Jameson').getByText(/^Items/))
      .toHaveTextContent('Items €18.50 · tips €0.00');
  });

  it('marks totals at an estimated rate, with the rate’s date', async () => {
    const { region, card } = await renderCards(
      dinnerWith({ bankUsd: 0, rate: 1.2, rateDate: '2026-03-06' }),
    );
    await expectLines(card('Ryan'), ['$131.39 est.', '€109.49']);
    await expect
      .element(region.getByText('Rate: 1 EUR = 1.2000 USD · rate of 2026-03-06'))
      .toBeVisible();
  });

  it("writes the rate in the viewer's number format, with grouping", async () => {
    const { region } = await renderCards(
      dinnerWith({ bankUsd: 0, displayCurrency: 'KRW', rate: 1450.5, rateDate: '2026-03-06' }),
    );
    await expect
      .element(region.getByText('Rate: 1 EUR = 1,450.5000 KRW · rate of 2026-03-06'))
      .toBeVisible();
  });

  it("writes the totals and the rate in the viewer's locale", async () => {
    const { region, card } = await renderCards(dinner, 'de-DE');
    await expectLines(card('Ryan'), [
      'Items 100,00\u00a0€ · tips 9,49\u00a0€',
      '120,44\u00a0$',
      '109,49\u00a0€',
    ]);
    await expect
      .element(region.getByText('Rate: 1 EUR = 1,1000 USD · based on bank charge'))
      .toBeVisible();
  });

  it('tells screen readers there are no participants while there are none', async () => {
    const { region } = await renderCards({ ...dinner, participants: [] });
    await expect.element(region.getByText("Nobody's on the bill yet.")).toBeInTheDocument();
  });

  it('says there are none only once the last card has gone', async () => {
    const { region, card, pageRest, show } = await renderCards(dinner);
    const nobody = region.getByText("Nobody's on the bill yet.");
    pageRest.touched();
    await show({ ...dinner, participants: [] });
    await expect.element(card('Ryan')).toBeVisible();
    await expect.element(nobody).not.toBeInTheDocument();

    pageRest.letGo();

    await expect.element(nobody).toBeInTheDocument();
    await expect.element(card('Ryan')).not.toBeInTheDocument();
  });

  it('says nothing of participants once there are some', async () => {
    const { region } = await renderCards(dinner);
    await expect.element(region.getByText("Nobody's on the bill yet.")).not.toBeInTheDocument();
  });

  it('says the date of an estimated rate is unknown when the receipt has none', async () => {
    const { region } = await renderCards(dinnerWith({ bankUsd: 0, rate: 1.2, rateDate: '' }));
    await expect
      .element(region.getByText('Rate: 1 EUR = 1.2000 USD · rate of unknown date'))
      .toBeVisible();
  });

  it('shows the date of an estimated rate as written, and says it can’t be read, when it isn’t a date', async () => {
    const { region } = await renderCards(
      dinnerWith({ bankUsd: 0, rate: 1.2, rateDate: '6th of March' }),
    );
    const rate = region.getByRole('paragraph').filter({ hasText: /^Rate:/ });
    await expect
      .element(rate)
      .toHaveTextContent("Rate: 1 EUR = 1.2000 USD · rate of 6th of March Can't read this date");
    await expect.element(rate.getByText("Can't read this date")).toBeVisible();
  });

  it('says nothing is unreadable of a rate date that is a date', async () => {
    const { region } = await renderCards(
      dinnerWith({ bankUsd: 0, rate: 1.2, rateDate: '2026-03-06' }),
    );
    await expect.element(region.getByText("Can't read this date")).not.toBeInTheDocument();
  });

  it('says on each card that it can’t read the card tip, which the tips count as 0', async () => {
    const { card } = await renderCards(dinnerWith({ cardTipEur: 'three euros' }));
    const ryansTips = card('Ryan').getByText(/^Items/);
    await expect
      .element(ryansTips)
      .toHaveTextContent("Items €100.00 · tips €7.30 Can't read this card tip");
    await expect.element(ryansTips.getByText("Can't read this card tip")).toBeVisible();
    await expect
      .element(card('Jameson').getByText(/^Items/))
      .toHaveTextContent("Items €37.00 · tips €2.70 Can't read this card tip");
  });

  it('says on each card that it can’t read the cash tip', async () => {
    const { card } = await renderCards(dinnerWith({ cashTipEur: '10,00' }));
    await expect
      .element(card('Ryan').getByText(/^Items/))
      .toHaveTextContent("Items €100.00 · tips €2.19 Can't read this cash tip");
  });

  it('says it can’t read either tip when both are unreadable, card first', async () => {
    const { card } = await renderCards(dinnerWith({ cardTipEur: 'three', cashTipEur: '-10' }));
    await expect
      .element(card('Ryan').getByText(/^Items/))
      .toHaveTextContent(
        "Items €100.00 · tips €0.00 Can't read this card tip Can't read this cash tip",
      );
  });

  it("shows each person's part of the tax and service charge, in proportion to what they ate", async () => {
    // €13.70 tax and €2.74 service charge on €137 of food: Ryan ate 100/137 of it.
    const { card } = await renderCards(dinnerWith({ tax: 13.7, serviceCharge: 2.74 }));
    await expect
      .element(card('Ryan').getByText(/^Items/))
      .toHaveTextContent('Items €100.00 · tax €10.00 · service charge €2.00 · tips €9.49');
    await expect
      .element(card('Jameson').getByText(/^Items/))
      .toHaveTextContent('Items €37.00 · tax €3.70 · service charge €0.74 · tips €3.51');
  });

  it('leaves out a part for a receipt with no tax or service charge', async () => {
    const { card } = await renderCards(dinnerWith({ tax: 0 }));
    await expect
      .element(card('Ryan').getByText(/^Items/))
      .toHaveTextContent('Items €100.00 · tips €9.49');
  });

  it('says on each card that it can’t read the tax, which counts as 0', async () => {
    const { card } = await renderCards(dinnerWith({ tax: 'ten euros' }));
    await expect
      .element(card('Ryan').getByText(/^Items/))
      .toHaveTextContent("Items €100.00 · tax €0.00 Can't read this tax · tips €9.49");
  });

  it('says nothing is unreadable of tips that are amounts', async () => {
    const { region } = await renderCards(dinner);
    await expect.element(region.getByText(/Can't read/)).not.toBeInTheDocument();
  });

  it('shows totals in the receipt’s currency only, and no rate, when there is nothing to convert to', async () => {
    const { region, card } = await renderCards(dinnerWith({ bankUsd: 0, displayCurrency: '' }));
    await expectLines(card('Ryan'), ['Items €100.00 · tips €9.49', '€109.49']);
    await expect.element(card('Ryan').getByText('$', { exact: false })).not.toBeInTheDocument();
    await expect.element(region.getByText(/^Rate:/)).not.toBeInTheDocument();
  });
});
