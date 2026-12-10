import { z } from 'zod';

// A browser's anonymous id, `urn:split:user:session:<uuid>`, made once and kept on the device. It
// names the user the sync service's token is for, so the service counts each device as one user.
// Nobody signs in, so the server can't check it and nothing trusts it. The owner chose the form on
// #237.
const sessionUserIdPattern =
  /^urn:split:user:session:[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const SESSION_USER_ID_PREFIX = 'urn:split:user:session:';

export const sessionUserIdSchema = z
  .string()
  .regex(sessionUserIdPattern, { message: 'Session user ids are urn:split:user:session:<uuid>.' })
  .brand<'SessionUserId'>();

/** A session user id that has been checked. Only parsing produces one. */
export type SessionUserId = z.infer<typeof sessionUserIdSchema>;

/** The session user id in `value`, or `null` when it isn't one. */
export function parseSessionUserId(value: unknown): SessionUserId | null {
  const result = sessionUserIdSchema.safeParse(value);
  return result.success ? result.data : null;
}

/**
 * A new session user id, from the version 4 UUID `randomUUID` makes, such as
 * `() => crypto.randomUUID()` in the shell. Throws when it makes anything else.
 */
export function createSessionUserId(randomUUID: () => string): SessionUserId {
  return sessionUserIdSchema.parse(`${SESSION_USER_ID_PREFIX}${randomUUID()}`);
}
