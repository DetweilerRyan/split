import { describe, expect, it, vi } from 'vitest';

import { createSessionUserId } from '@/domain/user/sessionUserId';

import { type RoomTokenFetch, requestRoomToken } from './roomToken';

const userId = createSessionUserId(() => crypto.randomUUID());
const request = { room: 'a room', userId };

function answering(status: number, body: unknown) {
  return vi.fn<RoomTokenFetch>(async () =>
    Promise.resolve(new Response(JSON.stringify(body), { status })),
  );
}

describe('requestRoomToken', () => {
  it('asks the route with the request as JSON, and gives the token it answers', async () => {
    const fetch = answering(200, { token: 'the token' });

    expect(await requestRoomToken(fetch, '/api/room-pass', request)).toStrictEqual({
      status: 'issued',
      token: 'the token',
    });
    expect(fetch).toHaveBeenCalledExactlyOnceWith('/api/room-pass', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(request),
    });
  });

  it('sends the headers and the signal it’s given, such as a phone’s last pass', async () => {
    const fetch = answering(200, { token: 'the token' });
    const { signal } = new AbortController();
    await requestRoomToken(fetch, '/api/room-pass', request, {
      headers: { 'x-room-pass': 'the last pass' },
      signal,
    });

    expect(fetch.mock.calls[0]?.[1]).toStrictEqual({
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-room-pass': 'the last pass' },
      body: JSON.stringify(request),
      signal,
    });
  });

  it('gives a refusal for a 4xx answer, which asking again won’t change', async () => {
    expect(await requestRoomToken(answering(403, 'no'), '/api/room-pass', request)).toStrictEqual({
      status: 'refused',
      reason: '"no"',
    });
  });

  it.each([429, 500])('fails for a %i answer, so the caller asks again', async (status) => {
    await expect(
      requestRoomToken(answering(status, 'later'), '/api/room-pass', request),
    ).rejects.toThrow(String(status));
  });
});
