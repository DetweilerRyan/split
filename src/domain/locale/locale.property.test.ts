import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { localeSchema, timeZoneSchema } from './locale';

// What parsing promises the code below a root: a locale or time zone that parses can be handed to
// `Intl` and `Temporal` without throwing, and parses the same way again.

/** Strings that are, or look like, language tags: real ones, their case changed, and any text. */
const localeLike = fc.oneof(
  fc.constantFrom('en-US', 'de-DE', 'fr-FR', 'ja-JP', 'ar-EG', 'zh-Hant-TW', 'en', 'und'),
  fc
    .tuple(
      fc.stringMatching(/^[a-zA-Z]{2,3}$/),
      fc.option(fc.stringMatching(/^[a-zA-Z]{4}$/), { nil: undefined }),
      fc.option(fc.stringMatching(/^([a-zA-Z]{2}|\d{3})$/), { nil: undefined }),
    )
    .map((parts) => parts.filter((part) => part !== undefined).join('-')),
  fc.string(),
);

/**
 * Strings that are, or look like, time zones: real ones, their case changed, offsets, date-time
 * strings Temporal reads a zone from, and any text.
 */
const timeZoneLike = fc.oneof(
  fc
    .tuple(
      fc.constantFrom(
        'UTC',
        'Europe/Rome',
        'Asia/Kolkata',
        'Pacific/Kiritimati',
        'America/St_Johns',
      ),
      fc.constantFrom(
        (id: string) => id,
        (id: string) => id.toLowerCase(),
        (id: string) => id.toUpperCase(),
      ),
    )
    .map(([id, write]) => write(id)),
  fc.constantFrom('00Z', '12:30Z', '2020-01-01T00:00Z', '2020-01-01T00:00+01:00[Europe/Rome]'),
  fc
    .tuple(
      fc.constantFrom('+', '-'),
      fc.integer({ min: 0, max: 30 }),
      fc.integer({ min: 0, max: 70 }),
    )
    .map(
      ([sign, hours, minutes]) =>
        `${sign}${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`,
    ),
  fc.string(),
);

describe('localeSchema', () => {
  it('gives only locales Intl formats in, which parse again as they are', () => {
    fc.assert(
      fc.property(localeLike, fc.double({ noNaN: true }), (tag, amount) => {
        const result = localeSchema.safeParse(tag);
        if (!result.success) return;
        expect(() => new Intl.NumberFormat(result.data).format(amount)).not.toThrow();
        expect(() => Intl.getCanonicalLocales(result.data)).not.toThrow();
        expect(localeSchema.parse(result.data)).toBe(tag);
      }),
    );
  });
});

describe('timeZoneSchema', () => {
  it('gives only time zones Temporal and Intl show a time in, which parse again as they are', () => {
    fc.assert(
      fc.property(
        timeZoneLike,
        fc.integer({ min: -8.64e15, max: 8.64e15 }),
        fc.constantFrom('en-US', 'de-DE'),
        (id, at, locale) => {
          const result = timeZoneSchema.safeParse(id);
          if (!result.success) return;
          const timeZone = result.data;
          expect(() =>
            Temporal.Instant.fromEpochMilliseconds(at).toZonedDateTimeISO(timeZone).toPlainDate(),
          ).not.toThrow();
          expect(() =>
            new Intl.DateTimeFormat(locale, { timeStyle: 'short', timeZone }).format(at),
          ).not.toThrow();
          expect(timeZoneSchema.parse(timeZone)).toBe(id);
        },
      ),
    );
  });
});
