import type { RoomId } from '@/domain/room/roomId';
import type { SessionUserId } from '@/domain/user/sessionUserId';

import { type PassHolderDeps, isCrossSite, issuerForHolder } from './passHolder';

/** What issues a token, as `issueRoomToken` takes it. */
type Granter = {
  readonly issue: (roomId: RoomId, userId: SessionUserId) => Promise<string>;
  readonly isNotSetUp: (error: unknown) => boolean;
};

export type RoomPassRouteDeps = Omit<PassHolderDeps, 'now'> & {
  /** Caps and rate limits a request, as `guardTokenRequest` does: its body, or the refusal. */
  readonly guard: (
    request: Request,
  ) => Promise<
    | { readonly status: 'refused'; readonly response: Response }
    | { readonly status: 'accepted'; readonly body: string }
  >;
  /** The answer to a request's `body` with `granter`'s token, as `issueRoomToken` gives it. */
  readonly answerWith: (granter: Granter, body: string, request: Request) => Promise<Response>;
  /** The time, in milliseconds since 1970. */
  readonly now: () => number;
  /** What signs a pass, as app/api/_room-pass/roomPassIssuer.ts gives it, which the route makes. */
  readonly passIssuer: Granter;
};

/**
 * What answers a request for a room pass. It joins the route's parts, and alone decides whose id a
 * pass carries: the one this server keeps for the browser, never the one the browser sends.
 */
export function roomPassRoute({
  guard,
  answerWith,
  now,
  passIssuer,
  ...holderDeps
}: RoomPassRouteDeps) {
  const deps = { ...holderDeps, now };
  return async function answer(request: Request): Promise<Response> {
    // Before the guard, which counts each request against its sender's limit.
    if (isCrossSite(request)) {
      return new Response('Only the app may ask for a room pass.', { status: 403 });
    }
    const guarded = await guard(request);
    if (guarded.status === 'refused') return guarded.response;
    const toHolder = issuerForHolder(request, deps, passIssuer);
    const issue = toHolder.issue.bind(toHolder);
    const issued = await answerWith({ ...passIssuer, issue }, guarded.body, request);
    const setCookie = toHolder.setCookie();
    if (setCookie !== null) issued.headers.append('Set-Cookie', setCookie);
    return issued;
  };
}
