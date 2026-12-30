import { z } from 'zod';

// A person's id, `urn:split:person:<uuid>`, made once, when the person is added, in the session
// id's format. It's random rather than made from the name, so two people may share a name, and
// someone joining with the name of a person removed is someone new. The owner chose "Own random id
// per person" on #401.
const participantIdPattern =
  /^urn:split:person:[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** What every person's id starts with, before its UUID. */
export const PARTICIPANT_ID_PREFIX = 'urn:split:person:';

export const participantIdSchema = z
  .string()
  // No message of its own: the app reads only whether an id parses, never why it doesn't.
  .regex(participantIdPattern)
  .brand<'ParticipantId'>();

/** A participant id that has been checked. Only parsing, or `createParticipantId`, produces one. */
export type ParticipantId = z.infer<typeof participantIdSchema>;

/**
 * A new person's id, from the version 4 UUID `randomUUID` makes, such as
 * `() => crypto.randomUUID()` in the shell. Throws when it makes anything else.
 */
export function createParticipantId(randomUUID: () => string): ParticipantId {
  return participantIdSchema.parse(`${PARTICIPANT_ID_PREFIX}${randomUUID()}`);
}

/** The participant id in `value`, or `null` when it isn't one. */
export function parseParticipantId(value: unknown): ParticipantId | null {
  const result = participantIdSchema.safeParse(value);
  return result.success ? result.data : null;
}
