import type { z } from 'zod';
import { zt } from 'zod-temporal';

/**
 * Whether `date` encodes as `YYYY-MM-DD`: in the ISO calendar, which adds no annotation, and in a
 * year written with four digits.
 */
function isWrittenPlainly(date: Temporal.PlainDate): boolean {
  return date.calendarId === 'iso8601' && date.year >= 1 && date.year <= 9999;
}

/**
 * The day an exchange rate is from, decoded from ISO 8601 text such as `2026-11-30` to a
 * `Temporal.PlainDate`, and encoded as `YYYY-MM-DD`. A day the calendar doesn't have, such as
 * `2026-02-30`, doesn't decode, and nor does year 0, a year past 9999, or another calendar.
 */
export const rateDateSchema = zt
  .plainDate()
  .refine(isWrittenPlainly, { error: 'must be an ISO date in a year from 0001 to 9999' });

/** The day an exchange rate is from. */
export type RateDate = z.infer<typeof rateDateSchema>;
