import { z } from 'zod';
import { zt } from 'zod-temporal';

import { writesAsIsoDate } from '@/utils/isoDate';
import type { ParsedField } from '@/utils/schemas/parsedFieldGeneric';

/** zod-temporal's codec from ISO 8601 text to a `Temporal.PlainDate`, which reads the text here. */
const isoDate = zt.plainDate();

/**
 * The day an exchange rate is from, decoded from ISO 8601 text such as `2026-11-30` to a
 * `Temporal.PlainDate`, after trimming it, and encoded as `YYYY-MM-DD`. A day the calendar doesn't
 * have, such as `2026-02-30`, doesn't decode, and nor does year 0, a year past 9999, or another
 * calendar. Other ISO 8601 forms decode to their date, such as `20261130` or a date and time.
 */
export const rateDateSchema = z.codec(
  z.string(),
  z
    .instanceof(Temporal.PlainDate)
    .refine(writesAsIsoDate, { error: 'must be an ISO date in a year from 0001 to 9999' }),
  {
    decode: (text, payload) => {
      const decoded = isoDate.safeDecode(text.trim());
      if (decoded.success) return decoded.data;
      payload.issues.push({
        code: 'custom',
        input: text,
        message: 'must be an ISO 8601 date, such as 2026-11-30',
      });
      return z.NEVER;
    },
    encode: (date) => date.toString(),
  },
);

/** The day an exchange rate is from. */
export type RateDate = z.infer<typeof rateDateSchema>;

/**
 * A rate date as text: `YYYY-MM-DD` when it decoded, the text as written when it didn't, and
 * `null` when there's none.
 */
export function rateDateText(field: ParsedField<RateDate>): string | null {
  switch (field.kind) {
    case 'valid':
      return rateDateSchema.encode(field.value);
    case 'invalid':
      return field.raw;
    case 'empty':
      return null;
  }
}
