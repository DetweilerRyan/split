import { type FunctionReference, getFunctionName } from 'convex/server';
import { ConvexError } from 'convex/values';
import { describe, expect, it, vi } from 'vitest';

import { createRoomId } from '@/domain/room/roomId';

import { convexLink, convexRoomDocServer } from './convexRoom';

const roomId = createRoomId(() => 'f47ac10b-58cc-4372-a567-0e02b2c3d479');

/**
 * The name of the function a call was given. Every reference to a function equals every other to
 * `toEqual`, so a test that compares references can't fail.
 */
function named(reference: unknown): string {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- the fake records what it was given as unknown, and Convex's reader takes its own type.
  return getFunctionName(reference as FunctionReference<'query' | 'mutation'>);
}

/** Convex's client, as far as a room reads it: one watched query, mutations and its connection. */
function fakeClient() {
  const held: {
    result: ArrayBuffer | null | undefined;
    failure: Error | null;
    onUpdate: () => void;
  } = { result: undefined, failure: null, onUpdate: () => {} };
  const connection = { isWebSocketConnected: false, hasEverConnected: false };
  const unwatched = vi.fn<() => void>();
  const unsubscribed = vi.fn<() => void>();
  const watchQuery = vi.fn<(query: unknown, args: unknown) => unknown>(() => ({
    localQueryResult() {
      if (held.failure !== null) throw held.failure;
      return held.result;
    },
    onUpdate(listener: () => void) {
      held.onUpdate = listener;
      return unwatched;
    },
  }));
  const mutation = vi.fn<
    (reference: unknown, args: { readonly update: ArrayBuffer }) => Promise<null>
  >(async () => Promise.resolve(null));
  const listeners: (() => void)[] = [];
  // oxlint-disable-next-line typescript/consistent-type-assertions -- a fake of the four members a room reads, which only a cast can pass for Convex's client.
  const client = {
    watchQuery,
    mutation,
    connectionState: () => connection,
    subscribeToConnectionState(listener: () => void) {
      listeners.push(listener);
      return unsubscribed;
    },
  } as unknown as Parameters<typeof convexRoomDocServer>[0];
  /** The server fails the watched query, as Convex's client reports it: by throwing on a read. */
  function fails(failure: Readonly<Error>): void {
    held.failure = failure;
    held.onUpdate();
  }
  /** The server answers the watched query, or answers it again. */
  function answers(result: ArrayBuffer | null): void {
    held.result = result;
    held.onUpdate();
  }
  return {
    client,
    held,
    connection,
    watchQuery,
    mutation,
    unwatched,
    unsubscribed,
    listeners,
    answers,
    fails,
  };
}

/** A browser that a test takes on and off line, and whose listeners it counts. */
function fakeBrowser() {
  const navigator = { onLine: true };
  const heard: { readonly event: string; readonly listener: () => void }[] = [];
  return {
    navigator,
    listening: (event: string) => heard.filter((entry) => entry.event === event).length,
    /** The browser goes on or off line, and tells whoever listens for it. */
    fires(event: 'online' | 'offline') {
      for (const entry of heard.filter((each) => each.event === event)) entry.listener();
    },
    addEventListener(event: string, listener: () => void) {
      heard.push({ event, listener });
    },
    removeEventListener(event: string, listener: () => void) {
      const at = heard.findIndex((entry) => entry.event === event && entry.listener === listener);
      if (at !== -1) heard.splice(at, 1);
    },
  };
}

describe("a room's document on Convex", () => {
  it('is watched by its room id, and passed on each time Convex answers', () => {
    const { client, watchQuery, answers } = fakeClient();
    const onDoc = vi.fn<(doc: ArrayBuffer | null) => void>();

    convexRoomDocServer(client, roomId, () => {}).watch(onDoc);
    expect(watchQuery).toHaveBeenCalledOnce();
    expect(named(watchQuery.mock.calls[0]?.[0])).toBe('rooms:get');
    expect(watchQuery.mock.calls[0]?.[1]).toEqual({ roomId });
    expect(onDoc).not.toHaveBeenCalled();

    const doc = new Uint8Array([1, 2]).buffer;
    answers(doc);
    answers(null);

    expect(onDoc.mock.calls).toEqual([[doc], [null]]);
  });

  it('is passed on at once when Convex already holds an answer, as for a room opened again', () => {
    const { client, held } = fakeClient();
    held.result = null;
    const onDoc = vi.fn<(doc: ArrayBuffer | null) => void>();

    convexRoomDocServer(client, roomId, () => {}).watch(onDoc);

    expect(onDoc).toHaveBeenCalledExactlyOnceWith(null);
  });

  it('stops being watched with what Convex gave to stop it', () => {
    const { client, unwatched } = fakeClient();

    expect(convexRoomDocServer(client, roomId, () => {}).watch(() => {})).toBe(unwatched);
  });

  it('is sent an update as exactly its bytes', async () => {
    const { client, mutation } = fakeClient();
    // A view of part of a larger buffer, as Yjs may give.
    const update = new Uint8Array([9, 1, 2, 3, 9]).subarray(1, 4);

    const answer = await convexRoomDocServer(client, roomId, () => {}).push(update);

    expect(answer).toEqual({ kind: 'taken' });
    expect(mutation).toHaveBeenCalledOnce();
    expect(named(mutation.mock.calls[0]?.[0])).toBe('rooms:push');
    expect(mutation.mock.calls[0]?.[1]).toMatchObject({ roomId });
    // Compared as bytes: two `ArrayBuffer`s are equal to `toEqual` whatever they hold.
    const sent = mutation.mock.calls[0]?.[1].update ?? new ArrayBuffer(0);
    expect([...new Uint8Array(sent)]).toEqual([1, 2, 3]);
  });

  it('answers that an update was refused when the function refuses it, with its code', async () => {
    const { client, mutation } = fakeClient();
    const refusal = new ConvexError('room-is-too-large');
    mutation.mockRejectedValueOnce(refusal);

    expect(await convexRoomDocServer(client, roomId, () => {}).push(new Uint8Array())).toEqual({
      kind: 'refused',
      reason: refusal,
    });
  });

  it('rejects when the call fails for any other reason, which may pass', async () => {
    const { client, mutation } = fakeClient();
    const failure = new Error('Server Error');
    mutation.mockRejectedValueOnce(failure);

    await expect(convexRoomDocServer(client, roomId, () => {}).push(new Uint8Array())).rejects.toBe(
      failure,
    );
  });

  it('reports a read Convex fails, and passes nothing on, then goes on listening', () => {
    const { client, held, answers, fails } = fakeClient();
    const onDoc = vi.fn<(doc: ArrayBuffer | null) => void>();
    const onError = vi.fn<(error: unknown) => void>();
    const refused = new Error('ArgumentValidationError');
    convexRoomDocServer(client, roomId, onError).watch(onDoc);

    expect(() => {
      fails(refused);
    }).not.toThrow();
    expect(onError).toHaveBeenCalledExactlyOnceWith(refused);
    expect(onDoc).not.toHaveBeenCalled();

    held.failure = null;
    answers(null);
    expect(onDoc).toHaveBeenCalledExactlyOnceWith(null);
  });
});

describe("a phone's link to Convex", () => {
  it.each([
    { socket: true, onLine: true, connected: true },
    { socket: true, onLine: false, connected: false },
    { socket: false, onLine: true, connected: false },
  ])(
    'is connected: $connected, with the socket open: $socket and the browser online: $onLine',
    ({ socket, onLine, connected }) => {
      const { client, connection } = fakeClient();
      const browser = fakeBrowser();
      connection.isWebSocketConnected = socket;
      browser.navigator.onLine = onLine;

      expect(convexLink(client, browser).state().connected).toBe(connected);
    },
  );

  it('says whether it has ever connected, as Convex does', () => {
    const { client, connection } = fakeClient();
    const link = convexLink(client, fakeBrowser());
    expect(link.state().everConnected).toBe(false);

    connection.hasEverConnected = true;

    expect(link.state().everConnected).toBe(true);
  });

  it("follows Convex's connection and the browser going on and off line, until stopped", () => {
    const { client, listeners, unsubscribed } = fakeClient();
    const browser = fakeBrowser();
    const listener = vi.fn<() => void>();

    const stop = convexLink(client, browser).subscribe(listener);
    expect(listeners).toEqual([listener]);
    expect([browser.listening('online'), browser.listening('offline')]).toEqual([1, 1]);

    browser.fires('offline');
    browser.fires('online');
    expect(listener).toHaveBeenCalledTimes(2);

    stop();

    expect(unsubscribed).toHaveBeenCalledOnce();
    expect([browser.listening('online'), browser.listening('offline')]).toEqual([0, 0]);
  });
});
