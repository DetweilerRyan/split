import { describe, expect, it } from 'vitest';

import { localeSchema, timeZoneSchema } from './locale';

describe('localeSchema', () => {
  it.each(['en-US', 'de-DE', 'en', 'zh-Hant-TW', 'sr-Latn-RS'])('takes %s', (tag) => {
    expect(localeSchema.safeParse(tag).success).toBe(true);
  });

  it.each([
    ['an empty tag', ''],
    ['a tag that is not BCP 47', 'not a locale'],
    ['an underscore', 'en_US'],
    ['a region in lower case, which Intl writes in upper case', 'en-us'],
    ['a language in upper case', 'EN-US'],
  ])('refuses %s', (_case, tag) => {
    const result = localeSchema.safeParse(tag);
    expect(result.success).toBe(false);
    expect(result.error?.issues.map((issue) => issue.message)).toEqual([
      'must be a BCP 47 language tag, written as Intl writes it, such as de-DE',
    ]);
  });
});

describe('timeZoneSchema', () => {
  it.each(['UTC', 'Europe/Rome', 'America/New_York', 'Pacific/Kiritimati', '+01:00'])(
    'takes %s',
    (id) => {
      expect(timeZoneSchema.safeParse(id).success).toBe(true);
    },
  );

  it.each([
    ['an empty zone', ''],
    ['a zone nobody named', 'Mars/Olympus_Mons'],
    ['a path to the zone file', ':/etc/localtime'],
    ['a time whose zone Temporal reads, which Intl refuses', '00Z'],
    ['a date-time with a zone in brackets', '2020-01-01T00:00+01:00[Europe/Rome]'],
    ['a zone in lower case, which Temporal writes in title case', 'europe/rome'],
  ])('refuses %s', (_case, id) => {
    const result = timeZoneSchema.safeParse(id);
    expect(result.success).toBe(false);
    expect(result.error?.issues.map((issue) => issue.message)).toEqual([
      'must be a time zone, written as Temporal writes it, such as Europe/Rome',
    ]);
  });
});
