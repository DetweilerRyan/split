import { z } from 'zod';

import type { RoomId } from '@/domain/room/roomId';
import { type SessionUserId, sessionUserIdSchema } from '@/domain/user/sessionUserId';
import { type Es256PrivateKey, readSignedJwt, signJwt } from '@/utils/signJwt';

// Who a room pass is issued to: an id this server makes for each browser, and keeps in a cookie it
// signs. A browser can't pick its id, or learn another's, so the id on a pass shows which browser
// asked. convex/here.ts relies on that to keep one phone's place on a room's list from another.

/** The cookie that holds a browser's id. Only this route is sent it, and no script can read it. */
export const HOLDER_COOKIE = 'split-pass-holder';

/** What the cookie's token is for, so a room pass can't stand in for it, nor it for a room pass. */
const HOLDER_AUDIENCE = 'splitsmart-pass-holder';

/** A year: a browser that comes back keeps its id. */
const KEPT_FOR_SECONDS = 365 * 24 * 60 * 60;

const holderSchema = z.object({ aud: z.literal(HOLDER_AUDIENCE), sub: sessionUserIdSchema });

export type PassHolderDeps = {
  /** The key room passes are signed with. Throws when the server has none. */
  readonly key: () => Es256PrivateKey;
  /** A new id, such as `createSessionUserId` makes. */
  readonly newId: () => SessionUserId;
  readonly subtle: Pick<SubtleCrypto, 'importKey' | 'sign' | 'verify'>;
};

/** The value of the cookie named `name` in a request's `Cookie` header, if it has one. */
function cookieIn(header: string | null, name: string): string | undefined {
  return (header ?? '')
    .split(';')
    .map((pair) => pair.trim().split('='))
    .find(([key]) => key === name)?.[1];
}

/**
 * The id of the browser that sent `request`: the one in its cookie when this server signed it, or
 * else a new one, with the `Set-Cookie` header that gives it to the browser. Throws what `key`
 * throws.
 */
export async function passHolder(
  request: Pick<Request, 'headers' | 'url'>,
  { key, newId, subtle }: PassHolderDeps,
): Promise<{ readonly id: SessionUserId; readonly setCookie: string | null }> {
  const sent = cookieIn(request.headers.get('cookie'), HOLDER_COOKIE);
  const known =
    sent === undefined
      ? undefined
      : holderSchema.safeParse(await readSignedJwt(sent, key(), subtle)).data;
  if (known !== undefined) return { id: known.sub, setCookie: null };

  const id = newId();
  const token = await signJwt({ aud: HOLDER_AUDIENCE, sub: id }, key(), subtle);
  // A page served over plain HTTP, as in development, can't be sent a `Secure` cookie.
  const secure = new URL(request.url).protocol === 'https:' ? '; Secure' : '';
  return {
    id,
    setCookie: `${HOLDER_COOKIE}=${token}; Path=/api/room-pass; Max-Age=${String(KEPT_FOR_SECONDS)}; HttpOnly; SameSite=Lax${secure}`,
  };
}

/**
 * What issues passes to the browser that sent `request`, whatever id it asks under: `issue` gives
 * `issuer`'s pass for the browser's own id. `setCookie` then gives the header that tells a new
 * browser its id, or null when it had one, or no pass was issued.
 */
export function issuerForHolder(
  request: Pick<Request, 'headers' | 'url'>,
  deps: PassHolderDeps,
  issuer: { readonly issue: (roomId: RoomId, userId: SessionUserId) => Promise<string> },
) {
  const made: { setCookie: string | null } = { setCookie: null };
  return {
    // The id the browser sent is left unused: it could be anyone's.
    async issue(roomId: RoomId): Promise<string> {
      const holder = await passHolder(request, deps);
      const pass = await issuer.issue(roomId, holder.id);
      made.setCookie = holder.setCookie;
      return pass;
    },
    setCookie: () => made.setCookie,
  };
}
