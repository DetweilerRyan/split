import { z } from 'zod';

import type { RoomId } from '@/domain/room/roomId';
import { LAST_PASS_HEADER, ROOM_PASS_AUDIENCE } from '@/domain/room/roomPass';
import { type SessionUserId, sessionUserIdSchema } from '@/domain/user/sessionUserId';
import { type Es256PrivateKey, readSignedJwt, signJwt } from '@/utils/signJwt';

// Who a room pass is issued to: an id this server makes for each browser, and keeps in a cookie it
// signs. A browser can't pick its id, or learn another's, so the id on a pass shows which browser
// asked. convex/here.ts relies on that to keep one phone's place on a room's list from another.

/** The cookie that holds a browser's id. Only this route is sent it, and no script can read it. */
export const HOLDER_COOKIE = 'split-pass-holder';
/** Its name over HTTPS. A browser takes a cookie so named only with `Secure`, and only over HTTPS. */
export const SECURE_HOLDER_COOKIE = `__Secure-${HOLDER_COOKIE}`;

/** What the cookie's token is for, so a room pass can't stand in for it, nor it for a room pass. */
const HOLDER_AUDIENCE = 'splitsmart-pass-holder';

/** A year from the last pass: a browser that comes back keeps its id. */
const KEPT_FOR_SECONDS = 365 * 24 * 60 * 60;

const holderSchema = z.object({ aud: z.literal(HOLDER_AUDIENCE), sub: sessionUserIdSchema });
const passSchema = z.object({
  aud: z.literal(ROOM_PASS_AUDIENCE),
  sub: sessionUserIdSchema,
  room: z.string(),
  exp: z.number(),
});

/**
 * How long after a pass ends it still shows whose it was. A phone that slept past its pass sends
 * it, so not none. A script can read a pass, so not for good.
 */
const LAST_PASS_GOOD_FOR_MS = 24 * 60 * 60 * 1000;

export type PassHolderDeps = {
  /** The key room passes are signed with. Throws when the server has none. */
  readonly key: () => Es256PrivateKey;
  /** A new id, such as `createSessionUserId` makes. */
  readonly newId: () => SessionUserId;
  readonly subtle: Pick<SubtleCrypto, 'importKey' | 'sign' | 'verify'>;
  /** Whether every page is served over HTTPS, as on Vercel, whatever address the request shows. */
  readonly alwaysSecure: boolean;
  /** The time, in milliseconds since 1970. */
  readonly now: () => number;
};

type Asked = Pick<Request, 'headers' | 'url'>;

/**
 * Each value of the holder's cookie in a request's `Cookie` header. Over HTTPS only the `__Secure-`
 * name counts: anyone on the network, or a page of a sibling site, can set the plain one.
 */
function cookiesIn(header: string | null, secure: boolean): readonly string[] {
  const named = secure ? SECURE_HOLDER_COOKIE : HOLDER_COOKIE;
  return (header ?? '')
    .split(';')
    .map((pair) => pair.trim().split('='))
    .flatMap(([name, value]) => (name === named && value !== undefined ? [value] : []));
}

/**
 * Whether a request came from a page of another site, by what the browser says. A cookie isn't sent
 * with such a request, so answering one would give the browser a new id over its own.
 */
export function isCrossSite(request: Pick<Request, 'headers'>): boolean {
  return request.headers.get('sec-fetch-site') === 'cross-site';
}

/**
 * Whether the browser reached the server over HTTPS. A proxy may pass the request on over plain
 * HTTP, so its address alone doesn't say.
 */
function isSecure({ headers, url }: Asked, alwaysSecure: boolean): boolean {
  const forwarded = headers.get('x-forwarded-proto')?.split(',')[0]?.trim();
  return alwaysSecure || forwarded === 'https' || new URL(url).protocol === 'https:';
}

/**
 * The id on the last pass a request sends, when this server signed it for `roomId` and it ended no
 * more than a day ago. A script can read a pass, where it can't read the cookie, so a pass counts
 * only for its own room, and not for long.
 */
async function holderOfLastPass(
  { headers }: Asked,
  { key, subtle, now }: PassHolderDeps,
  roomId: RoomId,
): Promise<SessionUserId | null> {
  const last = headers.get(LAST_PASS_HEADER);
  if (last === null) return null;
  const pass = passSchema.safeParse(await readSignedJwt(last, key(), subtle)).data;
  if (pass?.room !== roomId) return null;
  return pass.exp * 1000 > now() - LAST_PASS_GOOD_FOR_MS ? pass.sub : null;
}

/** The id in the first of the browser's cookies this server signed, or null with none. */
async function holderInCookie(request: Asked, deps: PassHolderDeps): Promise<SessionUserId | null> {
  const secure = isSecure(request, deps.alwaysSecure);
  for (const sent of cookiesIn(request.headers.get('cookie'), secure)) {
    const holder = holderSchema.safeParse(await readSignedJwt(sent, deps.key(), deps.subtle)).data;
    if (holder !== undefined) return holder.sub;
  }
  return null;
}

/**
 * The id of the browser that sent `request` for a pass to `roomId`: the one in its cookie, or else
 * on the last pass it sends for the room, or else a new one. `setCookie` is the header that has
 * the browser keep it for a year from now. It's null for an id taken from a pass: a pass counts
 * for its own room and a day, and a cookie made from one would count for every room, for a year.
 * Throws what `key` throws.
 */
export async function passHolder(
  request: Asked,
  deps: PassHolderDeps,
  roomId: RoomId,
): Promise<{ readonly id: SessionUserId; readonly setCookie: string | null }> {
  const kept = await holderInCookie(request, deps);
  const onLastPass = kept === null ? await holderOfLastPass(request, deps, roomId) : null;
  if (onLastPass !== null) return { id: onLastPass, setCookie: null };
  const id = kept ?? deps.newId();
  const token = await signJwt({ aud: HOLDER_AUDIENCE, sub: id }, deps.key(), deps.subtle);
  // A page served over plain HTTP, as in development, can't be sent a `Secure` cookie.
  const secure = isSecure(request, deps.alwaysSecure);
  const name = secure ? SECURE_HOLDER_COOKIE : HOLDER_COOKIE;
  return {
    id,
    setCookie: `${name}=${token}; Path=/api/room-pass; Max-Age=${String(KEPT_FOR_SECONDS)}; HttpOnly; SameSite=Lax${secure ? '; Secure' : ''}`,
  };
}

/**
 * What issues passes to the browser that sent `request`, whatever id it asks under: `issue` gives
 * `issuer`'s pass for the browser's own id. `setCookie` then gives the header that has the browser
 * keep its id, or null when no pass was issued, or its id came from its last pass.
 */
export function issuerForHolder(
  request: Asked,
  deps: PassHolderDeps,
  issuer: { readonly issue: (roomId: RoomId, userId: SessionUserId) => Promise<string> },
) {
  const made: { setCookie: string | null } = { setCookie: null };
  return {
    // The id the browser sent is left unused: it could be anyone's.
    async issue(roomId: RoomId): Promise<string> {
      const holder = await passHolder(request, deps, roomId);
      const pass = await issuer.issue(roomId, holder.id);
      made.setCookie = holder.setCookie;
      return pass;
    },
    setCookie: () => made.setCookie,
  };
}
