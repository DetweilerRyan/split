import type { ConvexClientOptions } from 'convex/browser';

type SocketClass = NonNullable<ConvexClientOptions['webSocketConstructor']>;

/** How Convex's client connects, with a way to drop a connection that has gone silent. */
export type DroppableSocket = {
  /** What the client makes its connections with. */
  readonly SocketClass: SocketClass;
  /** Calls `listener` each time the client has begun to open a connection, before it's up. */
  readonly onDial: (listener: () => void) => void;
  /** Calls `listener` each time a connection has opened. */
  readonly onOpen: (listener: () => void) => void;
  /** Calls `listener` each time the server sends anything on a connection. */
  readonly onMessage: (listener: () => void) => void;
  /** Whether the last connection is still opening. */
  readonly isConnecting: () => boolean;
  /** Drops the last connection, if it's still open, and has the client open another at once. */
  readonly drop: () => void;
};

/** What `createDroppableSocket` reads of the browser, which a composition root passes as `window`. */
export type SocketPlatform = {
  readonly WebSocket: SocketClass;
  readonly CloseEvent: typeof CloseEvent;
  readonly Event: typeof Event;
  readonly dispatchEvent: (event: Readonly<Event>) => boolean;
};

/**
 * A `WebSocket` class for one Convex client, and a way to drop its connection. A phone that moves
 * between networks can hold a connection that's dead without knowing. The client waits 60 s before
 * it doubts one, and a dead one doesn't say it has closed, so `drop` says so for it.
 *
 * `drop` also sends the window an `online` event, which Convex's client reconnects at once for. It
 * would otherwise wait up to 24 s. The event isn't trusted (`isTrusted`), so others can ignore it.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- The platform's `WebSocket` class makes sockets whose handlers the client sets.
export function createDroppableSocket(platform: SocketPlatform): DroppableSocket {
  const opened: { latest: WebSocket | null } = { latest: null };
  let dialled: (() => void) | null = null;
  let heard: (() => void) | null = null;
  let open: (() => void) | null = null;

  return {
    // oxlint-disable-next-line functional/no-classes -- Convex's client takes a class to make its connections with, and nothing else.
    SocketClass: class extends platform.WebSocket {
      // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- An address may be a `URL`, which can change.
      constructor(...args: Readonly<ConstructorParameters<SocketClass>>) {
        super(...args);
        opened.latest = this;
        this.addEventListener('open', () => open?.());
        this.addEventListener('message', () => heard?.());
        // Once the client has the socket this is making, and before that can open.
        void Promise.resolve().then(() => dialled?.());
      }
    },
    onDial(listener) {
      dialled = listener;
    },
    onOpen(listener) {
      open = listener;
    },
    onMessage(listener) {
      heard = listener;
    },
    isConnecting: () => opened.latest?.readyState === platform.WebSocket.CONNECTING,
    drop() {
      const { latest } = opened;
      opened.latest = null;
      // The client is already replacing one that's closed, and telling it again restarts its wait.
      if (latest !== null && latest.readyState <= platform.WebSocket.OPEN) {
        latest.onclose?.(new platform.CloseEvent('close', { code: 4000 }));
        latest.onopen = latest.onmessage = latest.onerror = latest.onclose = null;
        latest.close();
      }
      platform.dispatchEvent(new platform.Event('online'));
    },
  };
}
