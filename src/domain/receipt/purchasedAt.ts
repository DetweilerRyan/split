import { z } from 'zod';

/**
 * A purchase time as written: a date, and a time to the minute when one is written, after any
 * leading white space. Anything after the minutes, such as seconds or an offset, is ignored.
 */
const written = /^\s*(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}:\d{2}))?/;

const YEARS = { error: 'must be in a year from 0001 to 9999' };
const NOT_A_PURCHASE_TIME =
  'must be a date written YYYY-MM-DD, or a date and time written YYYY-MM-DDTHH:MM';

/** Whether `date` is in a year written with four digits, the only years `YYYY-MM-DD` can hold. */
function hasFourDigitYear({ year }: { readonly year: number }): boolean {
  return year >= 1 && year <= 9999;
}

/** Whether `dateTime` is on a whole minute, the finest a purchase time is written to. */
function isWholeMinute(dateTime: Temporal.PlainDateTime): boolean {
  return (
    dateTime.second === 0 &&
    dateTime.millisecond === 0 &&
    dateTime.microsecond === 0 &&
    dateTime.nanosecond === 0
  );
}

const purchasedAtValue = z.discriminatedUnion('kind', [
  z
    .object({
      kind: z.literal('date'),
      date: z.instanceof(Temporal.PlainDate).refine(hasFourDigitYear, YEARS),
    })
    .readonly(),
  z
    .object({
      kind: z.literal('dateTime'),
      dateTime: z
        .instanceof(Temporal.PlainDateTime)
        .refine(hasFourDigitYear, YEARS)
        .refine(isWholeMinute, { error: 'must be on a whole minute' }),
    })
    .readonly(),
]);

type PurchasedAtValue = z.output<typeof purchasedAtValue>;

/**
 * `text` read as a purchase time, or `null` when it doesn't start with a date, or names a date or
 * time the calendar doesn't have, which `Temporal` throws on, or year 0.
 */
function read(text: string): PurchasedAtValue | null {
  const [, day, time] = written.exec(text) ?? [];
  if (day === undefined) return null;
  try {
    const date = Temporal.PlainDate.from(day);
    if (!hasFourDigitYear(date)) return null;
    return time === undefined
      ? { kind: 'date', date }
      : { kind: 'dateTime', dateTime: Temporal.PlainDateTime.from(`${day}T${time}`) };
  } catch {
    return null;
  }
}

function encode(value: PurchasedAtValue): string {
  switch (value.kind) {
    case 'date':
      return value.date.toString();
    case 'dateTime':
      return value.dateTime.toString({ smallestUnit: 'minute' });
    default: {
      const unhandled: never = value;
      return unhandled;
    }
  }
}

/**
 * When a meal was paid, as the receipt prints it, in its own local time with no time zone. It
 * decodes `YYYY-MM-DD` text to a `Temporal.PlainDate`, and `YYYY-MM-DDTHH:MM` to a
 * `Temporal.PlainDateTime`, and encodes each back to that text. A space may stand for the `T`, and
 * anything after the minutes is ignored. A date or time the calendar doesn't have, such as
 * `2026-13-45` or `T25:99`, doesn't decode, and nor does year 0.
 */
export const purchasedAtSchema = z.codec(z.string(), purchasedAtValue, {
  decode: (text, payload) => {
    const value = read(text);
    if (value !== null) return value;
    payload.issues.push({ code: 'custom', input: text, message: NOT_A_PURCHASE_TIME });
    return z.NEVER;
  },
  encode,
});

/** When a meal was paid: a date, or a date and a time to the minute, with no time zone. */
export type PurchasedAt = z.infer<typeof purchasedAtSchema>;
