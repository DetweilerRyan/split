import { describe, expect, it } from 'vitest';
import { currencyCodeSchema, formatMoney, defaultCurrencyCode } from '../money/currency';
import {
  type RoomMeta,
  type RoomSnapshot,
  itemIdSchema,
  participantIdSchema,
  receiptItemFieldsSchema,
  roomMetaSchema,
} from './roomSnapshot';
import { buildExportText } from './exportText';
import { testLocale } from '@/domain/locale/locale.testing';

/** The participant id of the participant named `name`. */
function idOf(name: string) {
  return participantIdSchema.parse(`p-${name.toLowerCase()}`);
}

/**
 * Lunch in `currency` with these items and claimants, and with `details`, in the form the room
 * stores them, such as `{ bankUsd: 11 }`. Details it isn't given read as none.
 */
function receipt(
  currency: string,
  amounts: readonly (number | string)[],
  claimants: readonly (readonly string[])[],
  details: Partial<Readonly<Record<keyof RoomMeta, unknown>>> = {},
): RoomSnapshot {
  const names = ['Ana', 'Ben', 'Cy'];
  return {
    ...roomMetaSchema.parse({
      title: 'Lunch',
      address: '',
      phone: '',
      website: '',
      purchasedAt: '',
      mealType: '',
      cardTipEur: 0,
      cashTipEur: 0,
      bankUsd: 0,
      currency,
      displayCurrency: '',
      rate: 0,
      rateDate: '',
      ...details,
    }),
    whoIsHere: { status: 'online', here: [] },
    participants: names.map((name, colorIdx) => ({ id: idOf(name), name, colorIdx })),
    items: amounts.map((eur, order) => ({
      id: itemIdSchema.parse(`item-${order}`),
      ...receiptItemFieldsSchema(defaultCurrencyCode).parse({
        name: `Dish ${order + 1}`,
        en: '',
        eur,
        order,
      }),
      claims: Object.fromEntries(
        names.map((name) => [idOf(name), claimants[order]?.includes(name) === true]),
      ),
    })),
  };
}

// The summary formats money in the locale it's given, and so does the expected text; what these
// tests check is the amounts, not how they're written. One test checks German's own text.
const locale = testLocale('en-US');

function usd(amount: number) {
  return formatMoney(amount, currencyCodeSchema.decode('USD'), locale);
}
function eur(amount: number) {
  return formatMoney(amount, currencyCodeSchema.decode('EUR'), locale);
}
function jpy(amount: number) {
  return formatMoney(amount, currencyCodeSchema.decode('JPY'), locale);
}
function kwd(amount: number) {
  return formatMoney(amount, currencyCodeSchema.decode('KWD'), locale);
}

describe('buildExportText', () => {
  it("shows the extra cent of an item that doesn't divide evenly on the share that pays it", () => {
    // $1.00 three ways is 33 cents each, and the cent left over goes to the first claimant.
    expect(buildExportText(receipt('USD', [1], [['Ana', 'Ben', 'Cy']]), locale)).toBe(
      [
        '🧾 Lunch',
        '💱 Currency: USD',
        `Ana: ${usd(0.34)}`,
        `  • Dish 1: ${usd(0.34)} (1/3)`,
        `Ben: ${usd(0.33)}`,
        `  • Dish 1: ${usd(0.33)} (1/3)`,
        `Cy: ${usd(0.33)}`,
        `  • Dish 1: ${usd(0.33)} (1/3)`,
        `Total: ${usd(1)}`,
      ].join('\n'),
    );
  });

  it("gives each next item's leftover unit to the next claimant, so each line matches its total", () => {
    // ¥100 three ways is ¥33 each and ¥1 over: the first item's goes to Ana, the second's to Ben.
    expect(
      buildExportText(
        receipt(
          'JPY',
          [100, 100],
          [
            ['Ana', 'Ben', 'Cy'],
            ['Ana', 'Ben', 'Cy'],
          ],
        ),
        locale,
      ),
    ).toBe(
      [
        '🧾 Lunch',
        '💱 Currency: JPY',
        `Ana: ${jpy(67)}`,
        `  • Dish 1: ${jpy(34)} (1/3)`,
        `  • Dish 2: ${jpy(33)} (1/3)`,
        `Ben: ${jpy(67)}`,
        `  • Dish 1: ${jpy(33)} (1/3)`,
        `  • Dish 2: ${jpy(34)} (1/3)`,
        `Cy: ${jpy(66)}`,
        `  • Dish 1: ${jpy(33)} (1/3)`,
        `  • Dish 2: ${jpy(33)} (1/3)`,
        `Total: ${jpy(200)}`,
      ].join('\n'),
    );
  });

  it('converts each total at the bank charge, and lists the cash tip in the totals', () => {
    // The card paid €10.00 and the bank charged $11.00, so €1 is $1.10; Ana owes €10.00 and the
    // €2.00 cash tip, which is $13.20.
    const snapshot = receipt('EUR', [10], [['Ana']], {
      cashTipEur: 2,
      bankUsd: 11,
      displayCurrency: 'USD',
    });
    expect(buildExportText(snapshot, locale)).toBe(
      [
        '🧾 Lunch',
        '💱 Currency: EUR',
        '💱 Rate: 1 EUR = 1.1000 USD',
        `💳 Bank charged: ${usd(11)}`,
        `💶 Cash tip: ${eur(2)}`,
        `Ana: ${usd(13.2)} (${eur(12)})`,
        `  • Dish 1: ${eur(10)}`,
        `Ben: ${usd(0)} (${eur(0)})`,
        `Cy: ${usd(0)} (${eur(0)})`,
        `Total: ${eur(12)}`,
      ].join('\n'),
    );
  });

  it("writes the rate in the copier's number format, with grouping", () => {
    const snapshot = receipt('EUR', [10], [['Ana']], { displayCurrency: 'KRW', rate: 1450.5 });
    expect(buildExportText(snapshot, locale).split('\n')).toContain(
      '💱 Rate: 1 EUR = 1,450.5000 KRW (est.)',
    );
  });

  it('writes the amounts and the rate in the locale it is given', () => {
    const snapshot = receipt('EUR', [10], [['Ana']], { bankUsd: 11, displayCurrency: 'USD' });
    expect(buildExportText(snapshot, testLocale('de-DE'))).toBe(
      [
        '🧾 Lunch',
        '💱 Currency: EUR',
        '💱 Rate: 1 EUR = 1,1000 USD',
        '💳 Bank charged: 11,00\u00a0$',
        'Ana: 11,00\u00a0$ (10,00\u00a0€)',
        '  • Dish 1: 10,00\u00a0€',
        'Ben: 0,00\u00a0$ (0,00\u00a0€)',
        'Cy: 0,00\u00a0$ (0,00\u00a0€)',
        'Total: 10,00\u00a0€',
      ].join('\n'),
    );
  });

  it("writes a bank charge it can't read as written, and says so, converting at the stored rate", () => {
    // With no bank charge to go by, €10.00 converts at the stored 1.2 to $12.00.
    const snapshot = receipt('EUR', [10], [['Ana']], {
      bankUsd: '11,00',
      displayCurrency: 'USD',
      rate: 1.2,
    });
    expect(buildExportText(snapshot, locale)).toBe(
      [
        '🧾 Lunch',
        '💱 Currency: EUR',
        '💱 Rate: 1 EUR = 1.2000 USD (est.)',
        "💳 Bank charged: 11,00 (can't read this amount)",
        `Ana: ${usd(12)} (${eur(10)})`,
        `  • Dish 1: ${eur(10)}`,
        `Ben: ${usd(0)} (${eur(0)})`,
        `Cy: ${usd(0)} (${eur(0)})`,
        `Total: ${eur(10)}`,
      ].join('\n'),
    );
  });

  it("writes an item's price it can't read as written, and says so, counting it as 0", () => {
    expect(buildExportText(receipt('EUR', ['5,50'], [['Ana']]), locale)).toBe(
      [
        '🧾 Lunch',
        '💱 Currency: EUR',
        `Ana: ${eur(0)}`,
        "  • Dish 1: 5,50 (can't read this amount)",
        `Ben: ${eur(0)}`,
        `Cy: ${eur(0)}`,
        `Total: ${eur(0)}`,
      ].join('\n'),
    );
  });

  it("writes a rate's date it can't read as written, and says so", () => {
    const snapshot = receipt('EUR', [10], [['Ana']], {
      displayCurrency: 'USD',
      rate: 1.2,
      rateDate: '6th of March',
    });
    expect(buildExportText(snapshot, locale).split('\n')[2]).toBe(
      "💱 Rate: 1 EUR = 1.2000 USD (6th of March, can't read this date)",
    );
  });

  it("writes a cash tip it can't read as written, and says so, leaving it out of the totals", () => {
    expect(buildExportText(receipt('EUR', [10], [['Ana']], { cashTipEur: '2,00' }), locale)).toBe(
      [
        '🧾 Lunch',
        '💱 Currency: EUR',
        "💶 Cash tip: 2,00 (can't read this amount)",
        `Ana: ${eur(10)}`,
        `  • Dish 1: ${eur(10)}`,
        `Ben: ${eur(0)}`,
        `Cy: ${eur(0)}`,
        `Total: ${eur(10)}`,
      ].join('\n'),
    );
  });

  it("writes a card tip it can't read as written, and says so, leaving it out of the totals", () => {
    expect(
      buildExportText(
        receipt('EUR', [10], [['Ana']], { cardTipEur: 'three euros', cashTipEur: 2 }),
        locale,
      ),
    ).toBe(
      [
        '🧾 Lunch',
        '💱 Currency: EUR',
        "💳 Card tip: three euros (can't read this amount)",
        `💶 Cash tip: ${eur(2)}`,
        `Ana: ${eur(12)}`,
        `  • Dish 1: ${eur(10)}`,
        `Ben: ${eur(0)}`,
        `Cy: ${eur(0)}`,
        `Total: ${eur(12)}`,
      ].join('\n'),
    );
  });

  it("writes each person's part of the tax and service charge under their items", () => {
    // Ana claims $12.00 and Ben $4.00, so Ana pays three quarters of the tax and service charge.
    expect(
      buildExportText(
        receipt('USD', [12, 4], [['Ana'], ['Ben']], { tax: 1.6, serviceCharge: 2 }),
        locale,
      ),
    ).toBe(
      [
        '🧾 Lunch',
        '💱 Currency: USD',
        `Ana: ${usd(14.7)}`,
        `  • Dish 1: ${usd(12)}`,
        `  • Tax: ${usd(1.2)}`,
        `  • Service charge: ${usd(1.5)}`,
        `Ben: ${usd(4.9)}`,
        `  • Dish 2: ${usd(4)}`,
        `  • Tax: ${usd(0.4)}`,
        `  • Service charge: ${usd(0.5)}`,
        `Cy: ${usd(0)}`,
        `Total: ${usd(19.6)}`,
      ].join('\n'),
    );
  });

  it("writes a tax and a service charge it can't read as written, and says so, leaving them out of the totals", () => {
    expect(
      buildExportText(
        receipt('USD', [10], [['Ana']], { tax: '1,60', serviceCharge: 'two dollars' }),
        locale,
      ),
    ).toBe(
      [
        '🧾 Lunch',
        '💱 Currency: USD',
        "➕ Tax: 1,60 (can't read this amount)",
        "➕ Service charge: two dollars (can't read this amount)",
        `Ana: ${usd(10)}`,
        `  • Dish 1: ${usd(10)}`,
        `Ben: ${usd(0)}`,
        `Cy: ${usd(0)}`,
        `Total: ${usd(10)}`,
      ].join('\n'),
    );
  });

  it('counts only the claimants of an item when splitting it', () => {
    // KWD 1.001 two ways is 0.500 each and 0.001 over, which the first claimant, Ben, pays.
    expect(buildExportText(receipt('KWD', [1.001], [['Ben', 'Cy']]), locale)).toBe(
      [
        '🧾 Lunch',
        '💱 Currency: KWD',
        `Ana: ${kwd(0)}`,
        `Ben: ${kwd(0.501)}`,
        `  • Dish 1: ${kwd(0.501)} (1/2)`,
        `Cy: ${kwd(0.5)}`,
        `  • Dish 1: ${kwd(0.5)} (1/2)`,
        `Total: ${kwd(1.001)}`,
      ].join('\n'),
    );
  });
});
