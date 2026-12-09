import { type Locale, type TimeZone, localeSchema, timeZoneSchema } from './locale';

/** `tag` as a checked locale, for a test or a story, which passes a fixed one. */
export function testLocale(tag: string): Locale {
  return localeSchema.decode(tag);
}

/** `id` as a checked time zone, for a test or a story, which passes a fixed one. */
export function testTimeZone(id: string): TimeZone {
  return timeZoneSchema.decode(id);
}
