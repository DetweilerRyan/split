import { assert, describe, expect, it } from 'vitest';
import { currencyCodeSchema, defaultCurrencyCode } from '../money/currency';
import { rateDateText } from '../money/rateDate';
import { purchasedAtSchema } from './purchasedAt';
import {
  bankChargeCurrency,
  createItemId,
  findParticipant,
  parseItemId,
  parseParticipantId,
  participantId,
  participantFieldsSchema,
  participantIdSchema,
  receiptItemFieldsSchema,
  roomMetaSchema,
} from './roomSnapshot';

describe('parseParticipantId', () => {
  it('accepts an id participantId mints, in any script', () => {
    expect(parseParticipantId('p-sam')).toBe('p-sam');
    expect(parseParticipantId('p-josé-李-2')).toBe('p-josé-李-2');
    expect(parseParticipantId('p-हिन्दी')).toBe('p-हिन्दी');
  });

  it('accepts an id stored under the older ASCII-only rule', () => {
    expect(parseParticipantId('p-zo-lee')).toBe('p-zo-lee');
    expect(parseParticipantId('p-jos')).toBe('p-jos');
  });

  it('refuses p- on its own, the id the older rule gave a name with no ASCII letter or digit', () => {
    expect(parseParticipantId('p-')).toBeNull();
  });

  it('refuses an id with p- after other text, or a space in a later word', () => {
    expect(parseParticipantId('xp-sam')).toBeNull();
    expect(parseParticipantId('p-sam-lee kim')).toBeNull();
  });

  it('refuses an id with an empty word, a separator other than -, or no p- prefix', () => {
    expect(parseParticipantId('p--sam')).toBeNull();
    expect(parseParticipantId('p-sam-')).toBeNull();
    expect(parseParticipantId('p-sam lee')).toBeNull();
    expect(parseParticipantId('p-sam_lee')).toBeNull();
    expect(parseParticipantId('sam')).toBeNull();
    expect(parseParticipantId('P-sam')).toBeNull();
    expect(parseParticipantId('')).toBeNull();
  });

  it('refuses a value that is not a string', () => {
    expect(parseParticipantId(42)).toBeNull();
    expect(parseParticipantId(null)).toBeNull();
    expect(parseParticipantId(undefined)).toBeNull();
  });
});

describe('parseItemId', () => {
  it('accepts any text from 1 to 64 characters', () => {
    expect(parseItemId('item-0')).toBe('item-0');
    expect(parseItemId('item-1764000000000-a1b2c')).toBe('item-1764000000000-a1b2c');
    expect(parseItemId('x')).toBe('x');
    expect(parseItemId('x'.repeat(64))).toBe('x'.repeat(64));
  });

  it('refuses an empty id, one longer than 64 characters, and a value that is not a string', () => {
    expect(parseItemId('')).toBeNull();
    expect(parseItemId('x'.repeat(65))).toBeNull();
    expect(parseItemId(7)).toBeNull();
  });
});

describe('createItemId', () => {
  it('makes an id from the time and the first five base-36 digits of the random number', () => {
    expect(createItemId(1764000000000, 0.375)).toBe('item-1764000000000-di');
    expect(createItemId(1764000000000, 1 / 2048)).toBe('item-1764000000000-00ms4');
  });

  it('makes an id with no suffix from a random number of 0, which still parses', () => {
    expect(createItemId(1764000000000, 0)).toBe('item-1764000000000-');
    expect(parseItemId(createItemId(1764000000000, 0))).toBe('item-1764000000000-');
  });
});

describe('participantId', () => {
  it('lower-cases the name and joins its words with hyphens', () => {
    expect(participantId('Mary Ann')).toBe('p-mary-ann');
  });

  it('drops spacing and punctuation at either end', () => {
    expect(participantId('  (Sam!)  ')).toBe('p-sam');
  });

  it('keeps accented letters in their word', () => {
    expect(participantId('Zoë Lee')).toBe('p-zoë-lee');
    expect(participantId('José')).toBe('p-josé');
    expect(participantId('ZOË')).toBe('p-zoë');
  });

  it('gives an accent typed as a separate mark the same id as the accented letter', () => {
    expect(participantId('José')).toBe('p-josé');
  });

  it('gives fullwidth letters the same id as the plain ones', () => {
    expect(participantId('ＪＯＳＥ')).toBe('p-jose');
  });

  it('keeps names written in a non-Latin script', () => {
    expect(participantId('李')).toBe('p-李');
    expect(participantId('Мария')).toBe('p-мария');
    expect(participantId('محمد')).toBe('p-محمد');
    expect(participantId('हिन्दी')).toBe('p-हिन्दी');
  });

  it('gives different non-Latin names different ids', () => {
    expect(participantId('李')).not.toBe(participantId('王'));
  });

  it('keeps the words of a name that mixes scripts, symbols and digits', () => {
    expect(participantId('Ana 李')).toBe('p-ana-李');
    expect(participantId('José & 李 #2')).toBe('p-josé-李-2');
  });

  it('gives no id for a name with no letter or digit', () => {
    expect(participantId('!!!')).toBeNull();
    expect(participantId('🎉 & ❤️')).toBeNull();
    expect(participantId('́')).toBeNull();
    expect(participantId('   ')).toBeNull();
    expect(participantId('')).toBeNull();
  });
});

describe('findParticipant', () => {
  const sam = { id: participantIdSchema.parse('p-sam'), name: 'Sam' };

  it('finds the participant whose id the name gives', () => {
    expect(findParticipant([sam], ' SAM ')).toBe(sam);
  });

  it('finds a participant stored under an older id by its name', () => {
    const jose = { id: participantIdSchema.parse('p-jos'), name: 'José' };
    expect(findParticipant([sam, jose], 'josé')).toBe(jose);
  });

  it('finds nobody for a name with no letter or digit', () => {
    const stored = { id: participantIdSchema.parse('p-x'), name: '!!!' };
    expect(findParticipant([stored], '!!!')).toBeUndefined();
  });
});

describe('roomMetaSchema', () => {
  /** The room's details read from a `meta` map holding only `key`, set to `value`. */
  function readOnly(key: string, value: unknown) {
    return roomMetaSchema.parse({ [key]: value });
  }

  it.each([
    ['JPY', { kind: 'valid', value: 10_000_000_000_000 }],
    ['EUR', { kind: 'invalid', raw: '10000000000000' }],
  ])("reads the total and tips against the receipt's currency, %s, as %j", (currency, read) => {
    const meta = roomMetaSchema.parse({
      currency,
      total: 10_000_000_000_000,
      cardTipEur: 10_000_000_000_000,
      cashTipEur: 10_000_000_000_000,
    });
    expect([meta.total, meta.cardTipEur, meta.cashTipEur]).toStrictEqual([read, read, read]);
  });

  it('reads an amount stored within one currency as unreadable once the currency changes to one whose limit it passes', () => {
    // A device stored the tip in a JPY room, then someone chose KWD, whose limit is 10^10.
    const stored = { currency: 'JPY', cardTipEur: 20_000_000_000 };
    expect(roomMetaSchema.parse(stored).cardTipEur).toStrictEqual({
      kind: 'valid',
      value: 20_000_000_000,
    });
    expect(roomMetaSchema.parse({ ...stored, currency: 'KWD' }).cardTipEur).toStrictEqual({
      kind: 'invalid',
      raw: '20000000000',
    });
  });

  it.each([
    [
      { currency: 'EUR', displayCurrency: 'JPY' },
      { kind: 'valid', value: 10_000_000_000_000 },
    ],
    [{ currency: 'JPY' }, { kind: 'invalid', raw: '10000000000000' }],
    [
      { currency: 'JPY', displayCurrency: 'JPY' },
      { kind: 'invalid', raw: '10000000000000' },
    ],
  ])('reads the bank charge against its own currency, in %j as %j', (currencies, read) => {
    expect(
      roomMetaSchema.parse({ ...currencies, bankUsd: 10_000_000_000_000 }).bankUsd,
    ).toStrictEqual(read);
  });

  it('gives frozen details', () => {
    expect(Object.isFrozen(roomMetaSchema.parse({}))).toBe(true);
  });

  it('reads an empty map as the default details', () => {
    expect(roomMetaSchema.parse({})).toStrictEqual({
      title: 'European Receipt',
      address: '',
      phone: { kind: 'empty' },
      website: { kind: 'empty' },
      purchasedAt: { kind: 'empty' },
      mealType: '',
      total: { kind: 'empty' },
      tax: { kind: 'empty' },
      serviceCharge: { kind: 'empty' },
      cardTipEur: { kind: 'empty' },
      cashTipEur: { kind: 'empty' },
      bankUsd: { kind: 'empty' },
      currency: 'USD',
      displayCurrency: null,
      rate: null,
      rateDate: { kind: 'empty' },
    });
  });

  it('leaves out keys it does not know', () => {
    expect(readOnly('colour', 'red')).not.toHaveProperty('colour');
  });

  describe('text with a default', () => {
    it.each([
      ['Trattoria', 'Trattoria'],
      ['', 'European Receipt'],
      [42, 'European Receipt'],
      [{ text: 'Trattoria' }, 'European Receipt'],
    ])('reads a title stored as %j as %j', (stored, title) => {
      expect(readOnly('title', stored).title).toBe(title);
    });

    it.each([
      ['address', 7],
      ['mealType', true],
    ])('reads %s stored as something other than text as nothing', (key, stored) => {
      expect(readOnly(key, stored)).toMatchObject({ [key]: '' });
    });
  });

  describe('amounts', () => {
    it.each(['cardTipEur', 'cashTipEur', 'bankUsd'])('reads a missing %s as none', (key) => {
      expect(roomMetaSchema.parse({})).toMatchObject({ [key]: { kind: 'empty' } });
    });

    it.each([
      [12.5, { kind: 'valid', value: 12.5 }],
      ['12.50', { kind: 'valid', value: 12.5 }],
      [null, { kind: 'empty' }],
      ['  ', { kind: 'empty' }],
      ['12,50', { kind: 'invalid', raw: '12,50' }],
      [true, { kind: 'invalid', raw: 'true' }],
      [{ eur: 5 }, { kind: 'invalid', raw: '{"eur":5}' }],
      [Number.NaN, { kind: 'invalid', raw: 'NaN' }],
      // Past USD's limit, one cent and far past it: a device may have stored either.
      [100_000_000_000.01, { kind: 'invalid', raw: '100000000000.01' }],
      [-1e308, { kind: 'invalid', raw: '-1e+308' }],
    ])('reads a card tip stored as %j as %j', (stored, tip) => {
      expect(readOnly('cardTipEur', stored).cardTipEur).toStrictEqual(tip);
    });

    it.each([
      ['USD', 0, { kind: 'valid', value: 0 }],
      ['USD', -0, { kind: 'valid', value: 0 }],
      ['USD', -0.01, { kind: 'invalid', raw: '-0.01' }],
      ['USD', '-0.01', { kind: 'invalid', raw: '-0.01' }],
      ['JPY', -1, { kind: 'invalid', raw: '-1' }],
      ['CLF', -0.0001, { kind: 'invalid', raw: '-0.0001' }],
      ['USD', 100_000_000_000, { kind: 'valid', value: 100_000_000_000 }],
      ['USD', -100_000_000_000, { kind: 'invalid', raw: '-100000000000' }],
      ['JPY', 10_000_000_000_000, { kind: 'valid', value: 10_000_000_000_000 }],
    ])('reads a tip in %s stored as %j as %j, either tip', (currency, stored, tip) => {
      const meta = roomMetaSchema.parse({ currency, cardTipEur: stored, cashTipEur: stored });
      expect([meta.cardTipEur, meta.cashTipEur]).toStrictEqual([tip, tip]);
    });

    it('reads a negative bank charge as itself, since only tips are 0 or more', () => {
      expect(readOnly('bankUsd', -5).bankUsd).toStrictEqual({ kind: 'valid', value: -5 });
    });

    it.each(['cashTipEur', 'bankUsd'])('keeps the text of a %s that does not decode', (key) => {
      expect(readOnly(key, '12,50')).toMatchObject({ [key]: { kind: 'invalid', raw: '12,50' } });
    });
  });

  describe('free text with rules', () => {
    it.each(['phone', 'website', 'purchasedAt', 'rateDate'])(
      'reads a missing %s as none',
      (key) => {
        expect(roomMetaSchema.parse({})).toMatchObject({ [key]: { kind: 'empty' } });
      },
    );

    it.each([
      [' +34 600 123 ', { kind: 'valid', value: '+34 600 123' }],
      ['n/a', { kind: 'invalid', raw: 'n/a' }],
      [123, { kind: 'invalid', raw: '123' }],
    ])('reads a phone stored as %j as %j', (stored, phone) => {
      expect(readOnly('phone', stored).phone).toStrictEqual(phone);
    });

    it('reads a website as its text and the link it makes', () => {
      const { website } = readOnly('website', 'daenzoal29.com');
      assert(website.kind === 'valid', 'the website decodes');
      expect([website.value.text, website.value.url.href]).toStrictEqual([
        'daenzoal29.com',
        'https://daenzoal29.com/',
      ]);
    });

    it.each([
      ['not a website', 'not a website'],
      [false, 'false'],
    ])('keeps the text of a website stored as %j', (stored, raw) => {
      expect(readOnly('website', stored).website).toStrictEqual({ kind: 'invalid', raw });
    });

    it('reads a purchase time as the day it names', () => {
      const { purchasedAt } = readOnly('purchasedAt', '2026-11-30');
      assert(purchasedAt.kind === 'valid', 'the purchase time decodes');
      expect(purchasedAtSchema.encode(purchasedAt.value)).toBe('2026-11-30');
    });

    it.each([
      ['2026-13-45', '2026-13-45'],
      [{ day: 30 }, '{"day":30}'],
    ])('keeps the text of a purchase time stored as %j', (stored, raw) => {
      expect(readOnly('purchasedAt', stored).purchasedAt).toStrictEqual({ kind: 'invalid', raw });
    });

    it('reads a rate date as the day it names', () => {
      expect(rateDateText(readOnly('rateDate', '2026-11-30').rateDate)).toBe('2026-11-30');
    });

    it.each([
      ['30th of November', '30th of November'],
      [20261130, '20261130'],
    ])('keeps the text of a rate date stored as %j', (stored, raw) => {
      expect(readOnly('rateDate', stored).rateDate).toStrictEqual({ kind: 'invalid', raw });
    });
  });

  describe('currencies', () => {
    it.each([
      ['EUR', 'EUR'],
      ['eur', 'EUR'],
      ['nope', 'USD'],
      ['XYZ', 'USD'],
      ['xyz', 'USD'],
      ['CNH', 'USD'],
      ['dem', 'DEM'],
      ['', 'USD'],
      [978, 'USD'],
    ])("reads the receipt's currency stored as %j as %j", (stored, currency) => {
      expect(readOnly('currency', stored).currency).toBe(currency);
    });

    it.each([
      ['EUR', 'EUR'],
      ['eur', 'EUR'],
      ['dollars', null],
      ['XYZ', null],
      ['DEM', 'DEM'],
      ['', null],
      [null, null],
      [1, null],
    ])('reads the display currency stored as %j as %j', (stored, currency) => {
      expect(readOnly('displayCurrency', stored).displayCurrency).toBe(currency);
    });
  });

  describe('the rate', () => {
    it.each([
      [1.08, 1.08],
      ['1.5', 1.5],
      [0, null],
      [-1, null],
      ['abc', null],
      ['', null],
      [null, null],
      [true, null],
      [1_000_000_000, 1_000_000_000],
      [1_000_000_000.5, null],
      [1e308, null],
    ])('reads a rate stored as %j as %j', (stored, rate) => {
      expect(readOnly('rate', stored).rate).toBe(rate);
    });

    it('reads a missing rate as none', () => {
      expect(roomMetaSchema.parse({}).rate).toBeNull();
    });
  });
});

describe('receiptItemFieldsSchema', () => {
  it.each([
    [12.5, { kind: 'valid', value: 12.5 }],
    ['12.50', { kind: 'valid', value: 12.5 }],
    [undefined, { kind: 'empty' }],
    ['', { kind: 'empty' }],
    ['12,50', { kind: 'invalid', raw: '12,50' }],
    [[12], { kind: 'invalid', raw: '[12]' }],
    [100_000_000_000, { kind: 'valid', value: 100_000_000_000 }],
    [100_000_000_000.01, { kind: 'invalid', raw: '100000000000.01' }],
  ])("reads an item's price stored as %j as %j", (eur, price) => {
    expect(
      receiptItemFieldsSchema(defaultCurrencyCode).parse({ name: 'Pizza', en: '', eur, order: 0 }),
    ).toStrictEqual({
      name: 'Pizza',
      en: '',
      eur: price,
      order: 0,
    });
  });

  it("reads an item's price against the room's currency, so a price past its limit is unreadable", () => {
    const price = 20_000_000_000;
    const inJpy = receiptItemFieldsSchema(currencyCodeSchema.decode('JPY')).parse({ eur: price });
    const inKwd = receiptItemFieldsSchema(currencyCodeSchema.decode('KWD')).parse({ eur: price });
    expect(inJpy.eur).toStrictEqual({ kind: 'valid', value: price });
    expect(inKwd.eur).toStrictEqual({ kind: 'invalid', raw: '20000000000' });
  });

  it('reads an item with nothing stored as the default item, with no price', () => {
    expect(receiptItemFieldsSchema(defaultCurrencyCode).parse({})).toStrictEqual({
      name: 'Item',
      en: '',
      eur: { kind: 'empty' },
      order: 999,
    });
  });

  it.each([
    [3, 3],
    [-1.5, -1.5],
    ['2', 2],
    [-0, 0],
    ['first', 0],
    [Number.NaN, 0],
    [Infinity, 0],
    [true, 0],
    [[1], 0],
    [null, 999],
    [undefined, 999],
  ])("reads an item's order stored as %j as %j", (order, read) => {
    expect(receiptItemFieldsSchema(defaultCurrencyCode).parse({ order }).order).toBe(read);
  });
});

describe('participantFieldsSchema', () => {
  it.each([
    [0, 0],
    [6, 6],
    [8, 8],
    ['3', 3],
    [-0, 0],
    [-1, 0],
    [1.5, 0],
    [Number.NaN, 0],
    [Infinity, 0],
    ['blue', 0],
    [true, 0],
    [null, 0],
    [undefined, 0],
  ])("reads a participant's colour stored as %j as %j", (colorIdx, read) => {
    expect(participantFieldsSchema.parse({ name: 'Sam', colorIdx })).toStrictEqual({
      name: 'Sam',
      colorIdx: read,
    });
  });
});

describe('bankChargeCurrency', () => {
  const eur = currencyCodeSchema.decode('EUR');

  it("is the room's display currency", () => {
    expect(
      bankChargeCurrency({ currency: eur, displayCurrency: currencyCodeSchema.decode('JPY') }),
    ).toBe('JPY');
  });

  it('is USD when the room names no display currency', () => {
    expect(bankChargeCurrency({ currency: eur, displayCurrency: null })).toBe('USD');
  });

  it("is USD when the room's display currency is its receipt currency", () => {
    expect(bankChargeCurrency({ currency: eur, displayCurrency: eur })).toBe('USD');
  });
});
