import { assert, describe, expect, it } from 'vitest';

import { currencyCodeSchema, defaultCurrencyCode } from '@/domain/money/currency';
import { rateDateText } from '@/domain/money/rateDate';

import { purchasedAtSchema } from './purchasedAt';
import {
  bankChargeCurrency,
  createItemId,
  createParticipantId,
  findParticipant,
  parseItemId,
  parseParticipantId,
  nameKey,
  shownName,
  participantFieldsSchema,
  receiptItemFieldsSchema,
  roomMetaSchema,
} from './roomSnapshot';
import { personIdFor } from './roomSnapshot.testing';

describe('parseParticipantId', () => {
  it('accepts a person id: urn:split:person: and a version 4 UUID, in either case', () => {
    const id = 'urn:split:person:3f2b1c4d-1111-4222-8333-444455556666';
    expect(parseParticipantId(id)).toBe(id);
    expect(
      parseParticipantId(id.toUpperCase().replace('URN:SPLIT:PERSON:', 'urn:split:person:')),
    ).not.toBeNull();
  });

  it('refuses an id from the older rule, made from the name', () => {
    expect(parseParticipantId('p-sam')).toBeNull();
    expect(parseParticipantId('p-')).toBeNull();
  });

  it('refuses another kind of id, or a UUID that is not version 4', () => {
    expect(
      parseParticipantId('urn:split:user:session:3f2b1c4d-1111-4222-8333-444455556666'),
    ).toBeNull();
    expect(parseParticipantId('urn:split:person:3f2b1c4d-1111-1222-8333-444455556666')).toBeNull();
    expect(parseParticipantId('urn:split:person:3f2b1c4d-1111-4222-8333-44445555666')).toBeNull();
    expect(parseParticipantId('3f2b1c4d-1111-4222-8333-444455556666')).toBeNull();
    expect(parseParticipantId('')).toBeNull();
  });

  it('refuses a value that is not a string', () => {
    expect(parseParticipantId(42)).toBeNull();
    expect(parseParticipantId(null)).toBeNull();
    expect(parseParticipantId(undefined)).toBeNull();
  });
});

describe('createParticipantId', () => {
  it('makes a person id from the UUID it is given', () => {
    expect(createParticipantId(() => '3f2b1c4d-1111-4222-8333-444455556666')).toBe(
      'urn:split:person:3f2b1c4d-1111-4222-8333-444455556666',
    );
  });

  it('throws when it is given anything but a version 4 UUID', () => {
    expect(() => createParticipantId(() => 'not-a-uuid')).toThrow();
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

describe('nameKey', () => {
  it('lower-cases the name and joins its words with hyphens', () => {
    expect(nameKey('Mary Ann')).toBe('mary-ann');
  });

  it('drops spacing and punctuation at either end', () => {
    expect(nameKey('  (Sam!)  ')).toBe('sam');
  });

  it('keeps accented letters in their word', () => {
    expect(nameKey('Zoë Lee')).toBe('zoë-lee');
    expect(nameKey('ZOË')).toBe('zoë');
  });

  it('gives an accent typed as a separate mark the same key as the accented letter', () => {
    expect(nameKey('Jose\u0301')).toBe(nameKey('José'));
  });

  it('gives fullwidth letters the same key as the plain ones', () => {
    expect(nameKey('ＪＯＳＥ')).toBe('jose');
  });

  it('keeps names written in a non-Latin script, and tells them apart', () => {
    expect(nameKey('李')).toBe('李');
    expect(nameKey('Мария')).toBe('мария');
    expect(nameKey('हिन्दी')).toBe('हिन्दी');
    expect(nameKey('李')).not.toBe(nameKey('王'));
  });

  it('keeps the words of a name that mixes scripts, symbols and digits', () => {
    expect(nameKey('José & 李 #2')).toBe('josé-李-2');
  });

  it('gives no key for a name with no letter or digit', () => {
    expect(nameKey('!!!')).toBeNull();
    expect(nameKey('🎉 & ❤️')).toBeNull();
    expect(nameKey('́')).toBeNull();
    expect(nameKey('   ')).toBeNull();
    expect(nameKey('')).toBeNull();
  });
});

describe('findParticipant', () => {
  const sam = { id: personIdFor('sam'), name: 'Sam', number: null };
  const jose = { id: personIdFor('jose'), name: 'José', number: null };

  it('finds the participant shown by the name, written any way nameKey counts as the same', () => {
    expect(findParticipant([jose, sam], ' SAM ')).toBe(sam);
    expect(findParticipant([sam, jose], 'josé')).toBe(jose);
  });

  it('finds the person shown with a number by the name and the number', () => {
    const secondSam = { id: personIdFor('second sam'), name: 'sam', number: 2 };
    expect(findParticipant([jose, sam, secondSam], 'Sam')).toBe(sam);
    expect(findParticipant([jose, sam, secondSam], 'SAM 2')).toBe(secondSam);
    expect(findParticipant([jose, sam, secondSam], 'Sam 3')).toBeUndefined();
  });

  it('finds nobody for a name nobody has, or one with no letter or digit', () => {
    expect(findParticipant([sam], 'Samuel')).toBeUndefined();
    expect(
      findParticipant([{ id: personIdFor('x'), name: '!!!', number: null }], '!!!'),
    ).toBeUndefined();
  });
});

describe('shownName', () => {
  it('shows a name as typed, then its number when it has one', () => {
    expect(shownName({ name: 'Bob', number: null })).toBe('Bob');
    expect(shownName({ name: 'bob', number: 2 })).toBe('bob 2');
  });
});

describe('roomMetaSchema', () => {
  /** The room's details read from a `meta` map holding only `key`, set to `value`. */
  function readOnly(key: string, value: unknown) {
    return roomMetaSchema.parse({ [key]: value });
  }

  /**
   * The room's details read from a `meta` map holding only an exchange of `fields`, from USD, the
   * receipt's currency when the map names none.
   */
  function readExchange(fields: Readonly<Record<string, unknown>>) {
    return roomMetaSchema.parse({ exchange: { base: 'USD', ...fields } });
  }

  it.each([['USD'], [1.08], [null], [['USD', 1.08, '2026-11-30']]])(
    'reads an exchange stored as %j, not an object, as none',
    (stored) => {
      expect(readOnly('exchange', stored)).toMatchObject({
        displayCurrency: null,
        rate: null,
        rateDate: { kind: 'empty' },
      });
    },
  );

  it('reads no display currency, rate or date stored apart from the exchange', () => {
    expect(
      roomMetaSchema.parse({ displayCurrency: 'EUR', rate: 1.08, rateDate: '2026-11-30' }),
    ).toMatchObject({ displayCurrency: null, rate: null, rateDate: { kind: 'empty' } });
  });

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
      { currency: 'EUR', exchange: { currency: 'JPY' } },
      { kind: 'valid', value: 10_000_000_000_000 },
    ],
    [{ currency: 'JPY' }, { kind: 'invalid', raw: '10000000000000' }],
    [
      { currency: 'JPY', exchange: { currency: 'JPY' } },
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
      expect(rateDateText(readExchange({ date: '2026-11-30' }).rateDate)).toBe('2026-11-30');
    });

    it.each([
      ['30th of November', '30th of November'],
      [20261130, '20261130'],
    ])('keeps the text of a rate date stored as %j', (stored, raw) => {
      expect(readExchange({ date: stored }).rateDate).toStrictEqual({ kind: 'invalid', raw });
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
      expect(readExchange({ currency: stored }).displayCurrency).toBe(currency);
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
      expect(readExchange({ rate: stored }).rate).toBe(rate);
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
      receiptItemFieldsSchema(defaultCurrencyCode).parse({ name: 'Pizza', en: '', eur }),
    ).toStrictEqual({
      name: 'Pizza',
      en: '',
      eur: price,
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
    });
  });
});

describe('participantFieldsSchema', () => {
  it.each([
    ['Sam', 'Sam'],
    ['', 'Friend'],
    [undefined, 'Friend'],
    [42, 'Friend'],
  ])("reads a person's name stored as %j as %j, and nothing else", (name, read) => {
    expect(participantFieldsSchema.parse({ name, colorIdx: 3, order: 1 })).toStrictEqual({
      name: read,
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
