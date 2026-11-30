export type PurchaseTime = {
  /** The wall-clock date and time on the receipt, midnight when it shows no time. */
  readonly date: Temporal.PlainDateTime;
  readonly hasTime: boolean;
};

/**
 * Reads the local date, and the time when one is written, from the start of a purchase time such
 * as `2026-11-24T19:45`. Anything after the minutes, such as seconds or an offset, is ignored. A
 * date or time the calendar doesn't have, such as `2026-13-45`, `T25:99` or year 0, reads as
 * `null`.
 */
export function parsePurchasedAt(value: string): PurchaseTime | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/.exec(value.trim());
  const [, year = '', month = '', day = '', hour, minute] = match ?? [];
  // Year 0 is 1 BC in the ISO calendar Temporal uses; a receipt's calendar goes from AD 1.
  if (Number(year) < 1) return null;
  const hasTime = hour !== undefined && minute !== undefined;
  try {
    const date = Temporal.PlainDateTime.from(
      {
        year: Number(year),
        month: Number(month),
        day: Number(day),
        hour: hasTime ? Number(hour) : 0,
        minute: hasTime ? Number(minute) : 0,
      },
      { overflow: 'reject' },
    );
    return { date, hasTime };
  } catch {
    return null;
  }
}

/**
 * The purchase time's day and time of day, in the person's locale. Each format names UTC, though a
 * plain date or time has no zone and reads the same in any: native `Temporal` throws when the
 * default zone is one it doesn't recognise, such as `TZ=EST5`, an empty `TZ` or `TZ=:/etc/localtime`.
 */
export function formatPurchaseTime({ date, hasTime }: PurchaseTime) {
  const day = date.toPlainDate().toLocaleString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });
  const time = hasTime
    ? date
        .toPlainTime()
        .toLocaleString(undefined, { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' })
    : '';
  return { day, time };
}
