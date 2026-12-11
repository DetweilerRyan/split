import { describe, expect, it } from 'vitest';
import { currencyCodeSchema, defaultCurrencyCode, toMinor } from '../money/currency';
import { MAX_MINOR, amountSchema, maxAmount } from '../money/amount';
import iso4217 from '../money/iso4217.json' with { type: 'json' };
import { MAX_ITEMS, receiptSeedSchema } from './receiptSeed';
import { formatSeedIssues, seedProblems as problems } from './seedIssues.testing';

const seed = {
  title: 'Taverna',
  total: 5,
  cardTipEur: 0,
  cashTipEur: 0,
  bankUsd: 0,
  roster: [],
  items: [{ id: 'item-0', name: 'Taco (1/2)', en: 'Taco', eur: 5 }],
} as const;

/** Why the seed refuses a negative tip, after the field's name. */
const negativeTip =
  "must be at least 0, since a tip can't be negative; enter money taken off the bill, such as a discount, as an item with a negative eur";

/** Why the seed refuses a tip in `code` past its limit, `digits`, after the field's name. */
function tipLimit(code: string, digits: string) {
  return `must be from 0 to ${digits} ${code}, the largest amount SplitSmart splits in ${code}; check where the amount's decimal point is`;
}

describe('receiptSeedSchema', () => {
  it('reports indexed paths and duplicate ids', () => {
    const bad = { ...seed, items: [seed.items[0], { ...seed.items[0] }, { id: 'x', name: 1 }] };
    expect(problems(bad)).toEqual([
      'items[2].name must be a string',
      'items[2].en must be a string',
      'items[2].eur must be a finite number',
      'items[1].id "item-0" is duplicated: items[0] already uses it; give each item its own id, such as item-0, item-1, … in printed order',
    ]);
  });

  it('refuses an empty id that reads as an earlier item’s id, and says how to fix it (#145)', () => {
    const items = [
      { ...seed.items[0], id: 'item-1' },
      { ...seed.items[0], id: '' },
    ];
    expect(problems({ ...seed, items })).toEqual([
      'items[1].id is empty, so it is read as "item-1", which items[0] already uses; give each item its own id, such as item-0, item-1, … in printed order',
    ]);
  });

  it('refuses an id that an earlier empty id reads as (#145)', () => {
    const items = [
      { ...seed.items[0], id: '' },
      { ...seed.items[0], id: 'item-0' },
    ];
    expect(problems({ ...seed, items })).toEqual([
      'items[1].id "item-0" is duplicated: items[0], whose empty id is read as "item-0", already uses it; give each item its own id, such as item-0, item-1, … in printed order',
    ]);
  });

  it('reads an empty item id as item- and its place in the seed', () => {
    const items = [
      { ...seed.items[0], id: '' },
      { ...seed.items[0], id: '' },
      { ...seed.items[0], id: 'item-5' },
    ];
    expect(
      receiptSeedSchema.parse({ ...seed, total: 15, items }).items.map(({ id }) => id),
    ).toEqual(['item-0', 'item-1', 'item-5']);
  });

  it('refuses a receipt with no items, since a room needs an item to split', () => {
    expect(problems({ ...seed, total: 0, items: [] })).toEqual([
      'items must have at least one entry, since a room needs an item to split',
    ]);
  });

  it('rejects oversized payloads and non-finite amounts', () => {
    const many = Array.from({ length: 201 }, (_, i) => ({ ...seed.items[0], id: `item-${i}` }));
    expect(problems({ ...seed, items: many })).toEqual(['items must have at most 200 entries']);
    expect(problems({ ...seed, bankUsd: Infinity })).toEqual(['bankUsd must be a finite number']);
  });

  it('refuses a title past 200 characters, naming the limit', () => {
    expect(problems({ ...seed, title: 'a'.repeat(201) })).toEqual([
      'title must be at most 200 characters',
    ]);
  });

  it.each([
    ['JPY', 10_000_000_000_000, 1, '10000000000000'],
    ['EUR', 100_000_000_000, 0.01, '100000000000'],
    ['KWD', 10_000_000_000, 0.001, '10000000000'],
    ['CLF', 1_000_000_000, 0.0001, '1000000000'],
  ])(
    'takes amounts at the limit in %s, %d, and refuses one a minor unit past it, naming the limit',
    (currency, most, minorUnit, digits) => {
      const limit = `must be from -${digits} to ${digits} ${currency}, the largest amount SplitSmart splits in ${currency}; check where the amount's decimal point is`;
      const past = most + minorUnit;
      // Items at the limit and at minus the limit, with the tax and service charge, add up to the
      // total, the limit. The bank charge is in USD, the display currency when the seed names
      // none, so it's at USD's limit.
      const atLimit = {
        ...seed,
        currency,
        total: most,
        tax: most,
        serviceCharge: most,
        cardTipEur: most,
        cashTipEur: most,
        bankUsd: 100_000_000_000,
        items: [
          { ...seed.items[0], id: 'item-0', eur: most },
          { ...seed.items[0], id: 'item-1', eur: -most },
          { ...seed.items[0], id: 'item-2', eur: -most },
        ],
      };
      expect(problems(atLimit)).toStrictEqual([]);
      expect(problems({ ...atLimit, cardTipEur: past })).toStrictEqual([
        `cardTipEur ${tipLimit(currency, digits)}`,
      ]);
      expect(problems({ ...atLimit, cashTipEur: past })).toStrictEqual([
        `cashTipEur ${tipLimit(currency, digits)}`,
      ]);
      expect(problems({ ...atLimit, total: past })).toStrictEqual([`total ${limit}`]);
      expect(problems({ ...atLimit, tax: past })).toStrictEqual([
        `tax ${tipLimit(currency, digits)}`,
      ]);
      expect(problems({ ...atLimit, serviceCharge: past })).toStrictEqual([
        `serviceCharge ${tipLimit(currency, digits)}`,
      ]);
      expect(problems({ ...atLimit, total: -past })).toStrictEqual([`total ${limit}`]);
      expect(
        problems({
          ...atLimit,
          items: [{ ...seed.items[0], eur: past }, ...atLimit.items.slice(1)],
        }),
      ).toStrictEqual([`items[0].eur ${limit}`]);
    },
  );

  it.each([
    [{}, 100_000_000_000.01, 'USD', '100000000000'],
    [{ currency: 'JPY' }, 100_000_000_000.01, 'USD', '100000000000'],
    [{ currency: 'EUR', displayCurrency: 'JPY' }, 10_000_000_000_001, 'JPY', '10000000000000'],
    [{ currency: 'JPY', displayCurrency: 'KWD' }, 10_000_000_000.001, 'KWD', '10000000000'],
  ])(
    'refuses a bank charge in %j past the limit of its currency, %s',
    (currencies, past, code, digits) => {
      const limit = `must be from -${digits} to ${digits} ${code}, the largest amount SplitSmart splits in ${code}; check where the amount's decimal point is`;
      expect(problems({ ...seed, ...currencies, bankUsd: past })).toStrictEqual([
        `bankUsd ${limit}`,
      ]);
      expect(problems({ ...seed, ...currencies, bankUsd: -past })).toStrictEqual([
        `bankUsd ${limit}`,
      ]);
    },
  );

  it('refuses an amount past its limit alongside another field it refuses', () => {
    expect(problems({ ...seed, title: 1, cardTipEur: 100_000_000_000.01 })).toStrictEqual([
      'title must be a string',
      "cardTipEur must be from 0 to 100000000000 USD, the largest amount SplitSmart splits in USD; check where the amount's decimal point is",
    ]);
  });

  it.each(['cardTipEur', 'cashTipEur'] as const)(
    'takes a %s of 0, or minus zero, as 0',
    (field) => {
      expect(receiptSeedSchema.parse({ ...seed, [field]: 0 })[field]).toBe(0);
      expect(Object.is(receiptSeedSchema.parse({ ...seed, [field]: -0 })[field], 0)).toBe(true);
    },
  );

  it.each([
    ['JPY', -1],
    ['EUR', -0.01],
    ['KWD', -0.001],
    ['CLF', -0.0001],
  ])(
    'refuses a tip in %s of minus one minor unit, %d, in either field, saying a tip cannot be negative',
    (currency, least) => {
      expect(problems({ ...seed, currency, cardTipEur: least })).toStrictEqual([
        `cardTipEur ${negativeTip}`,
      ]);
      expect(problems({ ...seed, currency, cashTipEur: least })).toStrictEqual([
        `cashTipEur ${negativeTip}`,
      ]);
    },
  );

  it.each([
    ['USD', -100_000_000_000.01],
    ['JPY', -10_000_000_000_001],
    ['CLF', -1e300],
  ])(
    'refuses a tip in %s both negative and past the limit, %d, only for being negative',
    (currency, tip) => {
      expect(problems({ ...seed, currency, cardTipEur: tip, cashTipEur: tip })).toStrictEqual([
        `cardTipEur ${negativeTip}`,
        `cashTipEur ${negativeTip}`,
      ]);
    },
  );

  it('refuses a negative tip alongside another field it refuses, and even when the currency is refused', () => {
    expect(problems({ ...seed, title: 1, cashTipEur: -5 })).toStrictEqual([
      'title must be a string',
      `cashTipEur ${negativeTip}`,
    ]);
    expect(problems({ ...seed, currency: 'XYZ', cardTipEur: -5 })).toStrictEqual([
      `cardTipEur ${negativeTip}`,
      'currency must be an ISO 4217 currency code',
    ]);
  });

  it('leaves the amounts unchecked when the currency is refused, naming only the currency', () => {
    expect(problems({ ...seed, currency: 'XYZ', cardTipEur: 1e300 })).toStrictEqual([
      'currency must be an ISO 4217 currency code',
    ]);
  });

  it('leaves the bank charge unchecked when the display currency is refused', () => {
    expect(problems({ ...seed, displayCurrency: 'XYZ', bankUsd: 1e300 })).toStrictEqual([
      'displayCurrency must be an ISO 4217 currency code',
    ]);
  });

  it('decodes each amount in its currency, so the seed holds it as written', () => {
    const decoded = receiptSeedSchema.parse({
      ...seed,
      currency: 'JPY',
      displayCurrency: 'EUR',
      total: 10_000_000_000_000,
      bankUsd: 100_000_000_000,
      items: [{ ...seed.items[0], eur: 10_000_000_000_000 }],
    });
    expect([decoded.total, decoded.bankUsd, decoded.items[0]?.eur]).toStrictEqual([
      10_000_000_000_000, 100_000_000_000, 10_000_000_000_000,
    ]);
  });

  it('decodes a bank charge in the display currency, past USD’s limit but within its own', () => {
    const decoded = receiptSeedSchema.parse({
      ...seed,
      currency: 'EUR',
      displayCurrency: 'JPY',
      bankUsd: 10_000_000_000_000,
    });
    expect(decoded.bankUsd).toBe(10_000_000_000_000);
  });

  it('takes a rate at its limit, and refuses one past it, naming the limit', () => {
    const converted = { ...seed, currency: 'KWD', displayCurrency: 'IRR' };
    expect(problems({ ...converted, rate: 1_000_000_000 })).toStrictEqual([]);
    expect(problems({ ...converted, rate: 1_000_000_000.5 })).toStrictEqual([
      'rate must be at most 1000000000, the largest rate SplitSmart converts at; check the rate is 1 receipt-currency unit in the display currency',
    ]);
  });

  it("keeps a receipt's sums at the limit safe integers of minor units, in any currency", () => {
    // MAX_MINOR's arithmetic: the most items a seed holds, its tax, service charge and two tips,
    // each at the limit, add up to a safe integer of minor units, with room to spare.
    expect((MAX_ITEMS + 4) * MAX_MINOR).toBe(2.04e15);
    expect((MAX_ITEMS + 4) * MAX_MINOR * 4).toBeLessThanOrEqual(Number.MAX_SAFE_INTEGER);
    // Each currency's limit is MAX_MINOR minor units, whatever its decimals.
    for (const code of iso4217.known) {
      const currency = currencyCodeSchema.decode(code);
      expect(toMinor(maxAmount(currency), currency)).toBe(MAX_MINOR);
    }
  });

  it('refuses an amount written as text, which the room would read', () => {
    expect(problems({ ...seed, cardTipEur: '5' })).toEqual(['cardTipEur must be a finite number']);
  });

  it.each([
    [
      'website',
      'info@daenzoal29.com',
      'must be a website, such as daenzoal29.com or https://daenzoal29.com/menu',
    ],
    // Found by a soak run on #183: a host with an encoded label that doesn't decode isn't a URL.
    [
      'website',
      'café.xn--A.com?a=',
      'must be a website, such as daenzoal29.com or https://daenzoal29.com/menu',
    ],
    ['phone', 'n/a', 'must be a phone number, with at least one digit'],
    [
      'purchasedAt',
      '24/11/2026',
      'must be a date written YYYY-MM-DD, or a date and time written YYYY-MM-DDTHH:MM',
    ],
    [
      'purchasedAt',
      '2026-13-45',
      'must be a date written YYYY-MM-DD, or a date and time written YYYY-MM-DDTHH:MM',
    ],
    ['rateDate', '30/11/2026', 'must be an ISO 8601 date, such as 2026-11-30'],
    ['rateDate', '2026-02-30', 'must be an ISO 8601 date, such as 2026-11-30'],
  ])('refuses a %s of %j, naming the field and the form it takes', (field, value, form) => {
    expect(problems({ ...seed, [field]: value })).toEqual([`${field} ${form}`]);
  });

  it.each(['website', 'phone', 'purchasedAt', 'rateDate'])(
    'reads a blank %s as not printed, and writes it as empty text',
    (field) => {
      for (const blank of ['', '   ', '\t\n']) {
        const decoded = receiptSeedSchema.parse({ ...seed, [field]: blank });
        expect(decoded).toMatchObject({ [field]: '' });
        expect(receiptSeedSchema.encode(decoded)).toMatchObject({ [field]: '' });
      }
    },
  );

  it('rejects an unknown currency and reads a known one in upper case', () => {
    expect(problems({ ...seed, currency: 'XXXX' })).toEqual([
      'currency must be an ISO 4217 currency code',
    ]);
    expect(problems({ ...seed, displayCurrency: 'EURO' })).toEqual([
      'displayCurrency must be an ISO 4217 currency code',
    ]);
    expect(problems({ ...seed, currency: 'XYZ', displayCurrency: 'abc' })).toEqual([
      'currency must be an ISO 4217 currency code',
      'displayCurrency must be an ISO 4217 currency code',
    ]);
    expect(receiptSeedSchema.parse({ ...seed, currency: 'kwd' }).currency).toBe('KWD');
  });

  it('reads a display currency equal to the receipt currency, in any case, as none', () => {
    const decoded = receiptSeedSchema.parse({
      ...seed,
      currency: 'eur',
      displayCurrency: 'Eur',
      rate: 1.08,
    });
    expect(receiptSeedSchema.encode(decoded)).toStrictEqual({
      ...seed,
      currency: 'EUR',
      rate: 1.08,
    });
  });

  it('reads a display currency of USD as none when the seed names no currency, so is in USD', () => {
    const decoded = receiptSeedSchema.parse({ ...seed, displayCurrency: 'usd' });
    expect(receiptSeedSchema.encode(decoded)).toStrictEqual(seed);
  });

  it('keeps a display currency other than the receipt currency', () => {
    expect(
      receiptSeedSchema.parse({ ...seed, currency: 'EUR', displayCurrency: 'usd' }).displayCurrency,
    ).toBe('USD');
  });

  it('refuses to encode a value that is no seed, saying so', () => {
    // @ts-expect-error A seed is an object, which encoding takes.
    const encoded = receiptSeedSchema.safeEncode(null);
    expect(encoded.error?.issues.map(({ message }) => message)).toStrictEqual([
      'must be an object',
    ]);
  });

  it('refuses to encode a seed holding its own currency as display currency', () => {
    const decoded = receiptSeedSchema.parse({ ...seed, currency: 'JPY' });
    const encoded = receiptSeedSchema.safeEncode({ ...decoded, displayCurrency: decoded.currency });
    expect(encoded.error?.issues.map(({ message }) => message)).toStrictEqual([
      'displayCurrency must differ from currency',
    ]);
  });

  it('accepts items that add up to the total, a discount and a tax line included', () => {
    const items = [
      { id: 'item-0', name: 'Pizza', en: 'Pizza', eur: 12 },
      { id: 'item-1', name: 'Sconto', en: 'Discount', eur: -2 },
      { id: 'item-2', name: 'Servizio', en: 'Service charge', eur: 1.5 },
    ];
    expect(problems({ ...seed, currency: 'EUR', total: 11.5, items })).toEqual([]);
  });

  it('accepts items, tax and service charge that add up to the total, and decodes them', () => {
    const items = [{ id: 'item-0', name: 'Burger', en: 'Burger', eur: 16 }];
    const taxed = { ...seed, total: 19.6, tax: 1.6, serviceCharge: 2, items };
    expect(problems(taxed)).toEqual([]);
    const decoded = receiptSeedSchema.parse(taxed);
    expect([decoded.tax, decoded.serviceCharge]).toStrictEqual([1.6, 2]);
  });

  it('decodes a seed with no tax or service charge without them, so it encodes back to itself', () => {
    const decoded = receiptSeedSchema.parse(seed);
    expect(decoded).not.toHaveProperty('tax');
    expect(decoded).not.toHaveProperty('serviceCharge');
    expect(receiptSeedSchema.encode(decoded)).toStrictEqual(seed);
  });

  it('names the tax and service charge in the sum when the receipt has either', () => {
    const items = [{ id: 'item-0', name: 'Burger', en: 'Burger', eur: 16 }];
    expect(problems({ ...seed, total: 20, tax: 1.6, items })).toEqual([
      'total is 20.00 USD, but the items, tax and service charge add up to 17.60 USD, 2.40 USD less; find the missed line or charge: enter a missed tax in tax and a service charge in serviceCharge, and any other line, such as a rounding line, as an item',
    ]);
    expect(problems({ ...seed, total: 16, serviceCharge: 2, items })).toEqual([
      'total is 16.00 USD, but the items, tax and service charge add up to 18.00 USD, 2.00 USD more; remove a subtotal, VAT already in the prices or a line counted twice, or set tax to 0 if it is VAT already in the prices, or add a missed line that takes money off, such as a discount, a deposit return or a cash-rounding line',
    ]);
  });

  it('refuses a negative tax or service charge, saying to enter a refund as an item', () => {
    const refusal =
      "must be at least 0, since a tax or service charge can't be negative; enter a refund or reversal as an item with a negative eur";
    expect(problems({ ...seed, tax: -0.01, serviceCharge: -2 })).toEqual([
      `tax ${refusal}`,
      `serviceCharge ${refusal}`,
    ]);
  });

  it('refuses a tax or service charge that is not a number', () => {
    expect(problems({ ...seed, tax: '1.60', serviceCharge: null })).toEqual([
      'tax must be a finite number',
      'serviceCharge must be a finite number',
    ]);
  });

  it.each([
    ['EUR', 10.01, 10],
    ['EUR', 9.99, 10],
    ['JPY', 1001, 1000],
    ['JPY', 999, 1000],
    ['KWD', 10.001, 10],
    ['KWD', 9.999, 10],
  ])('accepts a %s total of %s for items of %s, one minor unit apart', (currency, total, eur) => {
    const items = [{ ...seed.items[0], eur }];
    expect(problems({ ...seed, currency, total, items })).toEqual([]);
  });

  it.each([
    [
      'EUR',
      10.02,
      10,
      'total is 10.02 EUR, but the items add up to 10.00 EUR, 0.02 EUR less; find the missed line or charge: enter a missed tax in tax and a service charge in serviceCharge, and any other line, such as a rounding line, as an item',
    ],
    [
      'JPY',
      998,
      1000,
      'total is 998 JPY, but the items add up to 1000 JPY, 2 JPY more; remove a subtotal, VAT already in the prices or a line counted twice, or set tax to 0 if it is VAT already in the prices, or add a missed line that takes money off, such as a discount, a deposit return or a cash-rounding line',
    ],
    [
      'KWD',
      10.002,
      10,
      'total is 10.002 KWD, but the items add up to 10.000 KWD, 0.002 KWD less; find the missed line or charge: enter a missed tax in tax and a service charge in serviceCharge, and any other line, such as a rounding line, as an item',
    ],
  ])(
    'refuses a %s total of %s for items of %s, giving the sum, the total and the difference',
    (currency, total, eur, message) => {
      const items = [{ ...seed.items[0], eur }];
      expect(problems({ ...seed, currency, total, items })).toEqual([message]);
    },
  );

  it('says to remove an extra line when the items add up to more than the total', () => {
    // VAT already in the price, entered as an item too.
    const items = [
      { id: 'item-0', name: 'Pizza', en: 'Pizza', eur: 19 },
      { id: 'item-1', name: 'PDV 25%', en: 'VAT 25%', eur: 3.8 },
    ];
    expect(problems({ ...seed, currency: 'EUR', total: 19, items })).toEqual([
      'total is 19.00 EUR, but the items add up to 22.80 EUR, 3.80 EUR more; remove a subtotal, VAT already in the prices or a line counted twice, or set tax to 0 if it is VAT already in the prices, or add a missed line that takes money off, such as a discount, a deposit return or a cash-rounding line',
    ]);
  });

  it('says to add a missed line that takes money off, such as cash rounding', () => {
    const items = [{ id: 'item-0', name: 'Köttbullar', en: 'Meatballs', eur: 123.45 }];
    expect(problems({ ...seed, currency: 'SEK', total: 123, items })).toEqual([
      'total is 123.00 SEK, but the items add up to 123.45 SEK, 0.45 SEK more; remove a subtotal, VAT already in the prices or a line counted twice, or set tax to 0 if it is VAT already in the prices, or add a missed line that takes money off, such as a discount, a deposit return or a cash-rounding line',
    ]);
  });

  it('says to find the missed line when the items add up to less than the total', () => {
    const items = [{ id: 'item-0', name: 'Pizza', en: 'Pizza', eur: 19 }];
    expect(problems({ ...seed, currency: 'EUR', total: 22.8, items })).toEqual([
      'total is 22.80 EUR, but the items add up to 19.00 EUR, 3.80 EUR less; find the missed line or charge: enter a missed tax in tax and a service charge in serviceCharge, and any other line, such as a rounding line, as an item',
    ]);
  });

  it('compares a seed that names no currency in USD', () => {
    expect(problems({ ...seed, total: 5.02 })).toEqual([
      'total is 5.02 USD, but the items add up to 5.00 USD, 0.02 USD less; find the missed line or charge: enter a missed tax in tax and a service charge in serviceCharge, and any other line, such as a rounding line, as an item',
    ]);
  });

  it('refuses a seed with no total, or one written as text', () => {
    const { total: _total, ...noTotal } = seed;
    expect(problems(noTotal)).toEqual(['total must be a finite number']);
    expect(problems({ ...seed, total: '5' })).toEqual(['total must be a finite number']);
  });

  it('refuses to encode a seed whose items no longer add up to its total', () => {
    const decoded = receiptSeedSchema.parse(seed);
    const encoded = receiptSeedSchema.safeEncode({
      ...decoded,
      total: amountSchema(defaultCurrencyCode).decode(6),
    });
    expect(encoded.error?.issues.map(({ code, path }) => ({ code, path }))).toStrictEqual([
      { code: 'custom', path: ['total'] },
    ]);
    expect(formatSeedIssues(encoded.error?.issues ?? [])).toStrictEqual([
      'total is 6.00 USD, but the items add up to 5.00 USD, 1.00 USD less; find the missed line or charge: enter a missed tax in tax and a service charge in serviceCharge, and any other line, such as a rounding line, as an item',
    ]);
  });

  it('refuses a rate that is not above 0', () => {
    expect(problems({ ...seed, rate: 0 })).toEqual(['rate must be a positive number']);
  });

  it('refuses a rate written as text, saying it must be a positive number', () => {
    expect(problems({ ...seed, rate: '1.08' })).toEqual(['rate must be a positive number']);
  });

  it('refuses items that are not an array, or an item that is not an object, saying so', () => {
    expect(problems({ ...seed, items: 'Taco' })).toEqual(['items must be an array']);
    expect(problems({ ...seed, items: ['Taco'] })).toEqual(['items[0] must be an object']);
  });

  it('refuses a roster that is not an array of names, or one past 50 names, naming the limit', () => {
    expect(problems({ ...seed, roster: 'Ana, Ben' })).toEqual([
      'roster must be an array of strings',
    ]);
    expect(problems({ ...seed, roster: Array.from({ length: 51 }, () => 'Ana') })).toEqual([
      'roster must have at most 50 entries',
    ]);
  });

  it('decodes each value with rules through its codec', () => {
    const decoded = receiptSeedSchema.parse({
      ...seed,
      website: ' daenzoal29.com ',
      phone: ' +39 06 1234 ',
      purchasedAt: '2026-11-24 19:30',
      rateDate: '2026-11-30',
      rate: 1.08,
    });
    expect(
      decoded.website !== undefined && decoded.website !== '' && decoded.website.url.href,
    ).toBe('https://daenzoal29.com/');
    expect(decoded.phone).toBe('+39 06 1234');
    expect(
      decoded.purchasedAt !== undefined &&
        decoded.purchasedAt !== '' &&
        decoded.purchasedAt.kind === 'dateTime' &&
        decoded.purchasedAt.dateTime.equals(Temporal.PlainDateTime.from('2026-11-24T19:30')),
    ).toBe(true);
    expect(
      decoded.rateDate instanceof Temporal.PlainDate &&
        decoded.rateDate.equals(Temporal.PlainDate.from('2026-11-30')),
    ).toBe(true);
  });

  it('encodes a decoded seed to its stored form, each value as its codec writes it', () => {
    const written = {
      title: 'Trattoria',
      address: 'Via Roma 29',
      phone: ' +39 06 1234 ',
      website: '  daenzoal29.com ',
      purchasedAt: '2026-11-24 19:30:15',
      mealType: 'Dinner',
      total: 18.5,
      cardTipEur: -0,
      cashTipEur: 2.5,
      bankUsd: 30.12,
      currency: 'eur',
      displayCurrency: 'usd',
      rate: 1.08,
      rateDate: ' 2026-11-30 ',
      roster: ['Ana'],
      items: [
        { id: '', name: 'Pane', en: 'Bread', eur: 2 },
        { id: 'pasta', name: 'Cacio e pepe', en: 'Pasta', eur: 16.5 },
      ],
    };
    expect(receiptSeedSchema.encode(receiptSeedSchema.parse(written))).toStrictEqual({
      ...written,
      phone: '+39 06 1234',
      website: 'daenzoal29.com',
      purchasedAt: '2026-11-24T19:30',
      cardTipEur: 0,
      currency: 'EUR',
      displayCurrency: 'USD',
      rateDate: '2026-11-30',
      items: [
        { id: 'item-0', name: 'Pane', en: 'Bread', eur: 2 },
        { id: 'pasta', name: 'Cacio e pepe', en: 'Pasta', eur: 16.5 },
      ],
    });
  });

  it('gives a frozen seed whose type is readonly at each level', () => {
    const parsed = receiptSeedSchema.parse({ ...seed, roster: ['Ana'] });
    expect(() => {
      // @ts-expect-error The seed's fields are readonly.
      parsed.title = 'x';
    }).toThrow(TypeError);
    // A seed whose display currency decodes as none is a new object, frozen too.
    const own = receiptSeedSchema.parse({ ...seed, currency: 'EUR', displayCurrency: 'EUR' });
    expect(() => {
      // @ts-expect-error The seed's fields are readonly.
      own.title = 'x';
    }).toThrow(TypeError);
    expect(() => {
      // @ts-expect-error Its roster is a readonly array.
      parsed.roster.push('Ben'); // oxlint-disable-line typescript/no-unsafe-call -- the @ts-expect-error above is the check: push is an error type because the roster is readonly.
    }).toThrow(TypeError);
    expect(() => {
      // @ts-expect-error Its items are a readonly array.
      parsed.items.push(seed.items[0]); // oxlint-disable-line typescript/no-unsafe-call -- as for the roster: push is an error type because the items are readonly.
    }).toThrow(TypeError);
    expect(() => {
      // @ts-expect-error Each item's fields are readonly.
      parsed.items[0].eur = 1;
    }).toThrow(TypeError);
  });

  it('describes the MCP tool input with no readOnly mark, which would tell a client not to send it', () => {
    const json = JSON.stringify(
      receiptSeedSchema['~standard'].jsonSchema.input({ target: 'draft-2020-12' }),
    );
    expect(json).toContain('"roster"');
    expect(json).not.toContain('readOnly');
  });

  // The input the tool served before its schemas were readonly, recorded from that schema (#69).
  // `.readonly()` must change nothing a client sees: no field, description or limit. Decoding
  // through the room's codecs (#183) changed only the website's description: an email is refused.
  // Reading a display currency equal to the receipt's as none (#262) changed the descriptions of
  // displayCurrency and bankUsd. The required total (#235) added `total`, and changed the items'
  // description: tax, service charges and discounts are now items. Splitting tax and service charge
  // by claims (#352) added `tax` and `serviceCharge`, and took them out of the items' and the
  // total's descriptions. Refusing a negative tax or service charge (#357) gave each a minimum of
  // 0.
  it('serves the MCP tool the input schema it served before it was readonly', () => {
    expect(receiptSeedSchema['~standard'].jsonSchema.input({ target: 'draft-2020-12' }))
      .toMatchInlineSnapshot(`
        {
          "$schema": "https://json-schema.org/draft/2020-12/schema",
          "properties": {
            "address": {
              "description": "Restaurant street address as printed on the receipt. Omit when not printed.",
              "maxLength": 200,
              "type": "string",
            },
            "bankUsd": {
              "description": "Bank/card charge in the display currency (USD when displayCurrency is omitted or equals currency). Overrides rate when set. Use 0 when unknown.",
              "type": "number",
            },
            "cardTipEur": {
              "description": "Tip paid by card, in the receipt currency, never negative. Use 0 when unknown.",
              "minimum": 0,
              "type": "number",
            },
            "cashTipEur": {
              "description": "Tip paid in cash, in the receipt currency, never negative. Use 0 when unknown.",
              "minimum": 0,
              "type": "number",
            },
            "currency": {
              "description": "ISO 4217 code printed on the receipt (EUR, JPY, KWD, ...). Omitted means USD. Ask the user if it cannot be determined.",
              "type": "string",
            },
            "displayCurrency": {
              "description": "ISO 4217 code that participant shares are converted to. Only set when the user supplies it. A code equal to currency is read as omitted.",
              "type": "string",
            },
            "items": {
              "description": "Receipt lines in printed order. CRITICAL: unroll quantities > 1 into separate 1x entries at the unit price. When the unit price doesn't divide the line's printed amount evenly, put the leftover on its last entry, so each line's entries add up to its printed amount. Enter each discount, deposit and cash-rounding line as an item, with a negative eur for one that takes money off. Never enter tax or a service charge as an item: they go in tax and serviceCharge. Never add a subtotal, or VAT already in the prices, as an item. The sum of eur, plus tax and serviceCharge, must equal total.",
              "items": {
                "properties": {
                  "en": {
                    "description": "English translation or concise explanation; repeat the name for English receipts.",
                    "maxLength": 200,
                    "type": "string",
                  },
                  "eur": {
                    "description": "Price of a SINGLE unit in the receipt currency (field name is historical). Use numbers, not formatted strings.",
                    "type": "number",
                  },
                  "id": {
                    "description": "Sequential unique ID in printed order: item-0, item-1, ...",
                    "maxLength": 64,
                    "type": "string",
                  },
                  "name": {
                    "description": "Item text as printed on the receipt. Multi-quantity items are suffixed "(1/2)", "(2/2)".",
                    "maxLength": 200,
                    "type": "string",
                  },
                },
                "required": [
                  "id",
                  "name",
                  "en",
                  "eur",
                ],
                "type": "object",
              },
              "maxItems": 200,
              "minItems": 1,
              "type": "array",
            },
            "mealType": {
              "description": "Short agent-inferred label for the occasion, e.g. "Dinner", "Birthday dinner", "Thanksgiving lunch". Omit when there is no basis for a guess.",
              "maxLength": 64,
              "type": "string",
            },
            "phone": {
              "description": "Restaurant phone number as printed, with at least one digit. Omit when not printed.",
              "maxLength": 64,
              "type": "string",
            },
            "purchasedAt": {
              "description": "When the meal was paid, the local time printed on the receipt, converted from the printed form to YYYY-MM-DDTHH:MM (or YYYY-MM-DD if no time). Omit when not printed.",
              "maxLength": 32,
              "type": "string",
            },
            "rate": {
              "description": "1 receipt-currency unit in the display currency. Never invent a rate; omit unless the user supplies one.",
              "exclusiveMinimum": 0,
              "maximum": 1000000000,
              "type": "number",
            },
            "rateDate": {
              "description": "Date of the rate, YYYY-MM-DD.",
              "maxLength": 32,
              "type": "string",
            },
            "roster": {
              "description": "Participant names. Use [] when unknown.",
              "items": {
                "maxLength": 200,
                "type": "string",
              },
              "maxItems": 50,
              "type": "array",
            },
            "serviceCharge": {
              "description": "Service charge the receipt adds, such as a printed gratuity or service line, in the receipt currency, all such lines added together, never negative. It is split in proportion to what each person claims. Never put a tip the diners added here: use cardTipEur or cashTipEur. Omit it, or use 0, when none is printed. Enter a refund or reversal as an item with a negative eur.",
              "minimum": 0,
              "type": "number",
            },
            "tax": {
              "description": "Tax the receipt adds on top of the item prices, in the receipt currency, all tax lines added together, never negative. It is split in proportion to what each person claims. Omit it, or use 0, when the prices include tax, such as VAT already in European prices, or when none is printed. Enter a refund or reversal as an item with a negative eur.",
              "minimum": 0,
              "type": "number",
            },
            "title": {
              "description": "Restaurant or receipt title. Use the merchant name, or "Receipt" if unknown.",
              "maxLength": 200,
              "type": "string",
            },
            "total": {
              "description": "The grand total printed on the receipt, before any tip, in the receipt currency: the amount the receipt's own lines add up to, any cash rounding included. Enter discounts, deposits and rounding lines as items, so the items, tax and serviceCharge add up to it.",
              "type": "number",
            },
            "website": {
              "description": "Restaurant website as printed, such as daenzoal29.com or https://daenzoal29.com/menu. Omit when no website is printed, such as when only an email, a social handle, a phone number or an IP address is.",
              "maxLength": 200,
              "type": "string",
            },
          },
          "required": [
            "title",
            "total",
            "cardTipEur",
            "cashTipEur",
            "bankUsd",
            "roster",
            "items",
          ],
          "type": "object",
        }
      `);
  });
});
