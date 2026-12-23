import { type ParticipantId, participantIdSchema } from './roomSnapshot';

/**
 * The id a test gives the person it labels `label`, in the room's own form: the same for the same
 * label, every time, and different for different labels, so a test can name a person's id without
 * keeping it, as a random id can't be.
 */
export function personIdFor(label: string): ParticipantId {
  // FNV-1a over the label's UTF-16 code units, from four seeds, for 32 hex digits.
  const units = Array.from({ length: label.length }, (_, index) => label.charCodeAt(index));
  const hex = [2166136261, 84696351, 1, 7]
    .map((seed) =>
      units
        .reduce((hash, unit) => Math.imul(hash ^ unit, 16777619) >>> 0, seed)
        .toString(16)
        .padStart(8, '0'),
    )
    .join('');
  return participantIdSchema.parse(
    `urn:split:person:${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20)}`,
  );
}

/** As `personIdFor`, in the short form a shared room uses. */
export function shortPersonIdFor(label: string): ParticipantId {
  return participantIdSchema.parse(personIdFor(label).slice(-12));
}

/**
 * `details`, written with the names the room reads them by, in the form the room stores them: the
 * currency shown, its rate and the rate's day together, as `exchange`, when any of them is given,
 * from the receipt's currency `details` gives, or USD, the room's default, when it gives none.
 */
export function storedDetails(
  details: Readonly<Record<string, unknown>>,
): Readonly<Record<string, unknown>> {
  const { displayCurrency, rate, rateDate, ...rest } = details;
  return displayCurrency === undefined && rate === undefined && rateDate === undefined
    ? rest
    : {
        ...rest,
        exchange: { base: rest.currency ?? 'USD', currency: displayCurrency, rate, date: rateDate },
      };
}
