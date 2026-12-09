import { z } from 'zod';

// The viewer's locale and time zone, which a composition root reads from the runtime and parses
// here, so code below it formats in checked values and never reads the runtime's defaults (#300).

/** Whether `value` is a BCP 47 language tag, written as `Intl` writes it, such as `de-DE`. */
function isCanonicalLocale(value: string): boolean {
  let canonical: string | undefined;
  try {
    [canonical] = Intl.getCanonicalLocales(value);
  } catch {
    // Intl refuses it, so it has no canonical form.
  }
  return canonical === value;
}

export const localeSchema = z
  .string()
  .refine(isCanonicalLocale, {
    message: 'must be a BCP 47 language tag, written as Intl writes it, such as de-DE',
  })
  .brand<'Locale'>();

/**
 * A language tag that has been checked, such as `en-US`. Only parsing produces one, so a format
 * can't be given a tag `Intl` would refuse, or an empty one it would read as the runtime's.
 */
export type Locale = z.infer<typeof localeSchema>;

/**
 * Whether `value` is a time zone, written as `Temporal` writes it, such as `Europe/Rome` or `UTC`.
 * Temporal also takes a date-time string and reads its zone, as `00Z` gives UTC, which Intl refuses.
 * Asking for the zone's name back, as written, refuses those.
 */
function isTimeZone(value: string): boolean {
  let named: string | undefined;
  try {
    named = Temporal.Instant.fromEpochMilliseconds(0).toZonedDateTimeISO(value).timeZoneId;
  } catch {
    // Temporal refuses it, so it names no zone.
  }
  return named === value;
}

export const timeZoneSchema = z
  .string()
  .refine(isTimeZone, {
    message: 'must be a time zone, written as Temporal writes it, such as Europe/Rome',
  })
  .brand<'TimeZone'>();

/**
 * A time zone that has been checked, such as `Europe/Rome`. Only parsing produces one, so a time
 * can't be shown in a zone `Temporal` or `Intl` would refuse.
 */
export type TimeZone = z.infer<typeof timeZoneSchema>;
