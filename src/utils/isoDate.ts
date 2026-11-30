/**
 * Whether a `Temporal` date, or date and time, writes as plain ISO 8601 text, such as
 * `2026-11-30`, which reads back as the same value. It must be in the ISO calendar, since another
 * adds an annotation such as `[u-ca=hebrew]`, and in a year from 1 to 9999, the years `YYYY`
 * holds. Year 0 and years past 9999 write as `0000` and `+010000`.
 */
export function writesAsIsoDate(date: {
  readonly calendarId: string;
  readonly year: number;
}): boolean {
  return date.calendarId === 'iso8601' && date.year >= 1 && date.year <= 9999;
}
