import type { Locale, TimeZone } from '@/domain/locale/locale';
import type { ParsedField } from '@/utils/schemas/parsedFieldGeneric';

import type { PurchasedAt } from './purchasedAt';

/**
 * The purchase time's day and time of day, in `locale`, the person's, with no time when the receipt
 * shows none. Each format names UTC, though a plain date or time has no zone and reads the same in
 * any. Without one, the format would read the runtime's default zone, and native `Temporal` throws
 * when that's one it doesn't recognise, such as `TZ=EST5`, an empty `TZ` or `TZ=:/etc/localtime`.
 */
export function formatPurchaseTime(purchasedAt: PurchasedAt, locale: Locale) {
  const date = purchasedAt.kind === 'date' ? purchasedAt.date : purchasedAt.dateTime.toPlainDate();
  const day = date.toLocaleString(locale, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });
  const time =
    purchasedAt.kind === 'dateTime'
      ? purchasedAt.dateTime
          .toPlainTime()
          .toLocaleString(locale, { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' })
      : '';
  return { day, time };
}

/**
 * A purchase time as one line of text, in `locale`: its day, and its time when the receipt shows
 * one, when it decoded; the text as written when it didn't; `null` when there's none.
 */
export function purchaseTimeText(field: ParsedField<PurchasedAt>, locale: Locale): string | null {
  switch (field.kind) {
    case 'valid': {
      const { day, time } = formatPurchaseTime(field.value, locale);
      return time !== '' ? `${day} · ${time}` : day;
    }
    case 'invalid':
      return field.raw;
    case 'empty':
      return null;
  }
}

/**
 * A purchase time as the room's heading writes it, in `locale`: the weekday, month and day spelled
 * out, with no year, then the time when the receipt shows one, such as "Friday, March 6 · 9:45 PM".
 * The text as written when it didn't decode; `null` when there's none. A plain date or time has no
 * zone, so it reads the same in `timeZone`, the viewer's, as in any other.
 */
export function purchaseDayText(
  field: ParsedField<PurchasedAt>,
  locale: Locale,
  timeZone: TimeZone,
): string | null {
  switch (field.kind) {
    case 'valid': {
      const purchasedAt = field.value;
      const date =
        purchasedAt.kind === 'date' ? purchasedAt.date : purchasedAt.dateTime.toPlainDate();
      const day = date.toLocaleString(locale, {
        weekday: 'long',
        month: 'long',
        day: 'numeric',
        timeZone,
      });
      if (purchasedAt.kind === 'date') return day;
      const time = purchasedAt.dateTime
        .toPlainTime()
        .toLocaleString(locale, { hour: 'numeric', minute: '2-digit', timeZone });
      return `${day} · ${time}`;
    }
    case 'invalid':
      return field.raw;
    case 'empty':
      return null;
  }
}
