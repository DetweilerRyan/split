import type { PurchasedAt } from './purchasedAt';
import type { ParsedField } from '@/utils/schemas/parsedFieldGeneric';

/**
 * The purchase time's day and time of day, in the person's locale, with no time when the receipt
 * shows none. Each format names UTC, though a plain date or time has no zone and reads the same in
 * any: native `Temporal` throws when the default zone is one it doesn't recognise, such as
 * `TZ=EST5`, an empty `TZ` or `TZ=:/etc/localtime`.
 */
export function formatPurchaseTime(purchasedAt: PurchasedAt) {
  const date = purchasedAt.kind === 'date' ? purchasedAt.date : purchasedAt.dateTime.toPlainDate();
  const day = date.toLocaleString(undefined, {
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
          .toLocaleString(undefined, { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' })
      : '';
  return { day, time };
}

/**
 * A purchase time as one line of text: its day, and its time when the receipt shows one, when it
 * decoded; the text as written when it didn't; `null` when there's none.
 */
export function purchaseTimeText(field: ParsedField<PurchasedAt>): string | null {
  switch (field.kind) {
    case 'valid': {
      const { day, time } = formatPurchaseTime(field.value);
      return time !== '' ? `${day} · ${time}` : day;
    }
    case 'invalid':
      return field.raw;
    case 'empty':
      return null;
  }
}
