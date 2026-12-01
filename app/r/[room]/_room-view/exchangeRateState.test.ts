import { describe, expect, it } from 'vitest';
import { rateSchema } from '@/domain/money/amount';
import { currencyCodeSchema } from '@/domain/money/currency';
import { rateDateSchema } from '@/domain/money/rateDate';
import { parsedFieldGenericSchema } from '@/utils/schemas/parsedFieldGeneric';
import {
  type CheckRecord,
  type RateState,
  type RefreshEnd,
  type RoomRate,
  converts,
  convertsTo,
  decodeReply,
  rateState,
  refreshEnded,
  refreshStatus,
  refreshTarget,
  sameRateState,
  sendsRefresh,
  typedRateDate,
} from './exchangeRateState';

const eur = currencyCodeSchema.decode('EUR');
const usd = currencyCodeSchema.decode('USD');
const gbp = currencyCodeSchema.decode('GBP');

/** A rate date as the room reads it from what's stored. */
function storedDate(stored: string) {
  return parsedFieldGenericSchema(rateDateSchema).parse(stored);
}

/** The receipt in euros, shown in dollars at 1.08, from 20 November. */
const inDollars: RoomRate = {
  currency: eur,
  displayCurrency: usd,
  rate: rateSchema.decode(1.08),
  rateDate: storedDate('2026-11-20'),
};

/** The receipt in euros, shown in no other currency. */
const inEuros: RoomRate = {
  currency: eur,
  displayCurrency: null,
  rate: null,
  rateDate: storedDate(''),
};

const dollarsState: RateState = {
  currency: 'EUR',
  displayCurrency: 'USD',
  rate: 1.08,
  rateDate: '2026-11-20',
};

const poundsState: RateState = {
  currency: 'EUR',
  displayCurrency: 'GBP',
  rate: 0.86,
  rateDate: '2026-11-20',
};

describe('decodeReply', () => {
  it('gives no reply when the provider gave none', () => {
    expect(decodeReply(null)).toBeNull();
  });

  it.each([0, -1.08, Number.NaN, Infinity])('gives no reply for a rate of %j', (rate) => {
    expect(decodeReply({ rate, date: '2026-11-20' })).toBeNull();
  });

  it('decodes a rate and its date', () => {
    const reply = decodeReply({ rate: 1.08, date: '2026-11-20' });
    expect(reply?.rate).toBe(1.08);
    expect(reply?.date?.toString()).toBe('2026-11-20');
  });

  it.each(['', '2026-02-30', 'yesterday'])(
    "keeps the rate, with no date, when the date %j isn't a day",
    (date) => {
      expect(decodeReply({ rate: 1.08, date })).toStrictEqual({ rate: 1.08, date: null });
    },
  );
});

describe('converts', () => {
  it('converts to another currency', () => {
    expect(converts('EUR', 'USD')).toBe(true);
  });

  it('converts to no currency when there is none', () => {
    expect(converts('EUR', '')).toBe(false);
  });

  it('needs no conversion to the receipt currency itself', () => {
    expect(converts('EUR', 'EUR')).toBe(false);
  });
});

describe('convertsTo', () => {
  it('converts to another currency', () => {
    expect(convertsTo(eur, usd)).toBe(true);
  });

  it('converts to no currency when there is none', () => {
    expect(convertsTo(eur, null)).toBe(false);
  });

  it('needs no conversion to the receipt currency itself', () => {
    expect(convertsTo(eur, eur)).toBe(false);
  });
});

describe('rateState', () => {
  it('writes the room’s rate as it is stored', () => {
    expect(rateState(inDollars)).toStrictEqual(dollarsState);
  });

  it("writes no display currency, rate or date as '', 0 and ''", () => {
    expect(rateState(inEuros)).toStrictEqual({
      currency: 'EUR',
      displayCurrency: '',
      rate: 0,
      rateDate: '',
    });
  });

  it("writes a rate date that isn't a day as it was stored", () => {
    expect(rateState({ ...inDollars, rateDate: storedDate('6th of March') })).toStrictEqual({
      ...dollarsState,
      rateDate: '6th of March',
    });
  });
});

describe('sameRateState', () => {
  it('counts two rates with the same values as the same', () => {
    expect(sameRateState(dollarsState, { ...dollarsState })).toBe(true);
  });

  it.each([
    ['receipt currency', { currency: 'GBP' }],
    ['display currency', { displayCurrency: 'GBP' }],
    ['rate', { rate: 1.09 }],
    ['rate date', { rateDate: '2026-11-21' }],
  ])('counts two rates with a different %s as different', (_case, change) => {
    expect(sameRateState(dollarsState, { ...dollarsState, ...change })).toBe(false);
  });
});

describe('refreshStatus', () => {
  const checked: CheckRecord = { at: 1_000, about: dollarsState };
  const failed: RefreshEnd = { status: 'failed', about: dollarsState };

  it('is idle, with no checked time, before any refresh', () => {
    expect(refreshStatus(null, null, [], dollarsState)).toStrictEqual({
      status: 'idle',
      checkedAt: null,
    });
  });

  it('is refreshing while a refresh of the current rate is out', () => {
    expect(refreshStatus(failed, checked, [poundsState, dollarsState], dollarsState)).toStrictEqual(
      { status: 'refreshing', checkedAt: 1_000 },
    );
  });

  it('is not refreshing while only a refresh of another rate is out', () => {
    expect(refreshStatus(null, null, [poundsState], dollarsState)).toStrictEqual({
      status: 'idle',
      checkedAt: null,
    });
  });

  it('shows how the last refresh ended, and when it checked, while the room has that rate', () => {
    const updated: RefreshEnd = {
      status: 'updated',
      about: dollarsState,
      reply: { rate: rateSchema.decode(1.08), date: rateDateSchema.decode('2026-11-20') },
    };
    expect(refreshStatus(updated, checked, [], dollarsState)).toStrictEqual({
      status: 'updated',
      checkedAt: 1_000,
    });
  });

  it('is idle, with no checked time, once the room has another rate', () => {
    expect(refreshStatus(failed, checked, [], poundsState)).toStrictEqual({
      status: 'idle',
      checkedAt: null,
    });
  });

  it('keeps the checked time beside a later failure of the same rate', () => {
    expect(refreshStatus(failed, checked, [], dollarsState)).toStrictEqual({
      status: 'failed',
      checkedAt: 1_000,
    });
  });

  it('drops the checked time when it was about another rate', () => {
    expect(
      refreshStatus(failed, { at: 1_000, about: poundsState }, [], dollarsState),
    ).toStrictEqual({ status: 'failed', checkedAt: null });
  });
});

describe('sendsRefresh', () => {
  it('sends a refresh of a rate to another currency', () => {
    expect(sendsRefresh(dollarsState, [])).toBe(true);
  });

  it('sends a refresh while only a refresh of another rate is out', () => {
    expect(sendsRefresh(dollarsState, [poundsState])).toBe(true);
  });

  it('sends no second refresh of a rate already out', () => {
    expect(sendsRefresh(dollarsState, [{ ...dollarsState }])).toBe(false);
  });

  it('sends no refresh when there is no display currency', () => {
    expect(sendsRefresh(rateState(inEuros), [])).toBe(false);
  });

  it('sends no refresh when the display currency is the receipt currency', () => {
    expect(sendsRefresh({ ...dollarsState, displayCurrency: 'EUR' }, [])).toBe(false);
  });
});

describe('refreshTarget', () => {
  it('refreshes the rate to the display currency', () => {
    expect(refreshTarget(inDollars, [])).toBe('USD');
  });

  it('refreshes the rate while only a refresh of another rate is out', () => {
    expect(refreshTarget(inDollars, [poundsState])).toBe('USD');
  });

  it('refreshes nothing while a refresh of the same rate is out', () => {
    expect(refreshTarget(inDollars, [dollarsState])).toBeNull();
  });

  it('refreshes nothing when there is no display currency', () => {
    expect(refreshTarget(inEuros, [])).toBeNull();
  });

  it('refreshes nothing when the display currency is the receipt currency', () => {
    expect(refreshTarget({ ...inDollars, displayCurrency: eur }, [])).toBeNull();
  });

  it('refreshes the rate to a display currency that has no rate yet', () => {
    expect(refreshTarget({ ...inEuros, displayCurrency: gbp }, [])).toBe('GBP');
  });
});

describe('refreshEnded', () => {
  const reply = { rate: rateSchema.decode(1.09), date: rateDateSchema.decode('2026-11-21') };

  it('ends with nothing when the room’s rate changed while the refresh was out', () => {
    expect(refreshEnded(dollarsState, poundsState, reply)).toBeNull();
  });

  it('ends with nothing when the rate changed and the refresh failed', () => {
    expect(refreshEnded(dollarsState, poundsState, null)).toBeNull();
  });

  it('fails, about the rate it started from, when there is no reply', () => {
    expect(refreshEnded(dollarsState, dollarsState, null)).toStrictEqual({
      status: 'failed',
      about: dollarsState,
    });
  });

  it('is unchanged when the reply is the rate and day the room has', () => {
    const same = { rate: rateSchema.decode(1.08), date: rateDateSchema.decode('2026-11-20') };
    expect(refreshEnded(dollarsState, dollarsState, same)).toStrictEqual({
      status: 'unchanged',
      about: dollarsState,
    });
  });

  it('updates to the reply, about the rate it leaves the room with', () => {
    expect(refreshEnded(dollarsState, dollarsState, reply)).toStrictEqual({
      status: 'updated',
      about: { ...dollarsState, rate: 1.09, rateDate: '2026-11-21' },
      reply,
    });
  });

  it('updates when the reply is the same rate from another day', () => {
    const later = { rate: rateSchema.decode(1.08), date: rateDateSchema.decode('2026-11-21') };
    expect(refreshEnded(dollarsState, dollarsState, later)).toStrictEqual({
      status: 'updated',
      about: { ...dollarsState, rateDate: '2026-11-21' },
      reply: later,
    });
  });

  it('updates to a reply with no day, about a rate with no date', () => {
    const undated = { rate: rateSchema.decode(1.08), date: null };
    expect(refreshEnded(dollarsState, dollarsState, undated)).toStrictEqual({
      status: 'updated',
      about: { ...dollarsState, rateDate: '' },
      reply: undated,
    });
  });
});

describe('typedRateDate', () => {
  // 23:30 UTC on 30 November 2026: already 1 December in Kiritimati, at UTC+14.
  const beforeUtcMidnight = Temporal.Instant.from('2026-11-30T23:30Z').epochMilliseconds;
  const rate = rateSchema.decode(1.1);

  it('gives no rate no day', () => {
    expect(typedRateDate(null, beforeUtcMidnight, 'UTC')).toBeNull();
  });

  it('dates a rate with the day in UTC', () => {
    expect(typedRateDate(rate, beforeUtcMidnight, 'UTC')?.toString()).toBe('2026-11-30');
  });

  it('dates a rate with the day in the time zone given, which may differ from UTC', () => {
    expect(typedRateDate(rate, beforeUtcMidnight, 'Pacific/Kiritimati')?.toString()).toBe(
      '2026-12-01',
    );
  });
});
