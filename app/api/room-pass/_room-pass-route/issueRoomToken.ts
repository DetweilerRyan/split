import { z } from 'zod';

import { roomIdSchema } from '@/domain/room/roomId';
import type { RoomId } from '@/domain/room/roomId';
import { sessionUserIdSchema } from '@/domain/user/sessionUserId';
import type { SessionUserId } from '@/domain/user/sessionUserId';
import { type ErrorRoute, requestErrorLine } from '@/utils/requestErrorLine';

/** What a browser sends to ask for a token: the room it's opening, and its session user id. */
const tokenRequest = z.object({ room: roomIdSchema, userId: sessionUserIdSchema });

/**
 * What the route needs to let a browser into a room: a token for it. `isNotSetUp` tells which
 * refusals mean the server isn't set up to reach the issuer.
 */
export type RoomTokenGranter = {
  /** A token that lets `userId` read and write `roomId`, and no other room. */
  readonly issue: (roomId: RoomId, userId: SessionUserId) => Promise<string>;
  readonly isNotSetUp: (error: unknown) => boolean;
};

/**
 * The answer to a browser's request for a room token, `body`: the token, as `{ "token" }`, for
 * the room it names and no other. Anyone with a room's link may open it, so any room id the app
 * makes gets a token. The answer is an error, as text, when the body isn't a request (400), the
 * room isn't a SplitSmart room id (403), `tokenIssuer` isn't set up (500), or it can't issue a
 * token (503). The browser stops asking after a 400 or 403, and retries after the others. Each
 * 500 and 503 logs its error as one line, as the server logs any other, for `route`, with the room
 * and the device's session user id, and never the token.
 */
export async function issueRoomToken(
  tokenIssuer: RoomTokenGranter,
  body: string,
  route: ErrorRoute,
): Promise<Response> {
  const request = tokenRequest.safeParse(parsedJson(body));
  if (!request.success) return refusalFor(request.error.issues);
  const { room: roomId, userId } = request.data;
  try {
    const token = await tokenIssuer.issue(roomId, userId);
    return Response.json({ token }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    console.error(requestErrorLine(error, route, { roomId, userId }));
    if (tokenIssuer.isNotSetUp(error)) {
      // The browser shows only that it can't connect, so the line above says why.
      return refusal(500, "SplitSmart's server isn't set up to open rooms.");
    }
    return refusal(503, "The server couldn't issue a token. Try again.");
  }
}

/**
 * The refusal for a request that doesn't parse, by the field its issues name: the room first, as a
 * 403, since no token can open it; then the user id; then a body that isn't a request at all.
 */
function refusalFor(issues: readonly z.core.$ZodIssue[]): Response {
  const fields = new Set(issues.map((issue) => issue.path[0]));
  if (fields.has('room')) return refusal(403, "That isn't a SplitSmart room id.");
  if (fields.has('userId')) {
    return refusal(400, "That isn't a session user id, urn:split:user:session:<uuid>.");
  }
  return refusal(400, 'Send JSON of the form {"room": "<room id>", "userId": "<user id>"}.');
}

/** `body` parsed as JSON, or `undefined` when it isn't JSON. */
function parsedJson(body: string): unknown {
  try {
    return JSON.parse(body);
  } catch {
    return undefined;
  }
}

function refusal(status: number, reason: string): Response {
  return new Response(reason, {
    status,
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}
