import { z } from 'zod';

import type { SessionUserId } from '@/domain/user/sessionUserId';

// How a phone asks one of the app's token routes for a token to open a room with. Each route
// answers alike, as app/api/_room-token/issueRoomToken.ts says.

/** The part of the browser's `fetch` that asks for a token. */
export type RoomTokenFetch = (
  url: string,
  init: {
    readonly method: 'POST';
    readonly headers: Readonly<Record<string, string>>;
    readonly body: string;
    readonly signal?: Readonly<AbortSignal>;
  },
) => Promise<Pick<Response, 'ok' | 'status' | 'text' | 'json'>>;

/** A route's answer: a token, or why it will never give one. */
export type RoomTokenAnswer =
  | { readonly status: 'issued'; readonly token: string }
  | { readonly status: 'refused'; readonly reason: string };

/** What a token route answers with a token. */
const issuedToken = z.object({ token: z.string() });

/**
 * The answer of the token route at `path` to `request`. A 4xx answer other than 429 is a refusal
 * for good. Any other failure rejects, and asking again later may work. `more` adds headers, and a
 * signal that gives the request up.
 */
export async function requestRoomToken(
  fetch: RoomTokenFetch,
  path: string,
  request: { readonly room: string | undefined; readonly userId: SessionUserId },
  more: {
    readonly headers?: Readonly<Record<string, string>>;
    readonly signal?: Readonly<AbortSignal>;
  } = {},
): Promise<RoomTokenAnswer> {
  const response = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...more.headers },
    body: JSON.stringify(request),
    ...(more.signal === undefined ? {} : { signal: more.signal }),
  });
  // Asking again won't change a 4xx answer, except a 429, which says to wait.
  if (response.status >= 400 && response.status < 500 && response.status !== 429) {
    return { status: 'refused', reason: await response.text() };
  }
  if (!response.ok) {
    throw new Error(
      `The token route answered "${String(response.status)}" with ${JSON.stringify(await response.text())}.`,
    );
  }
  return { status: 'issued', ...issuedToken.parse(await response.json()) };
}
