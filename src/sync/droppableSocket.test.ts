import { describe, expect, it, vi } from 'vitest';

import { createDroppableSocket } from './droppableSocket';

/** A socket that never connects, and records how it was closed. */
// oxlint-disable-next-line functional/no-classes -- Stands in for the browser's `WebSocket`, which is one.
class FakeSocket extends EventTarget {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  readyState = 0;
  onopen: (() => void) | null = () => undefined;
  onmessage: (() => void) | null = () => undefined;
  onerror: (() => void) | null = () => undefined;
  onclose: ((event: Readonly<CloseEvent>) => void) | null = null;
  readonly close = vi.fn<() => void>();
  constructor(readonly url: string) {
    super();
  }
}

function dropping() {
  const events: Event[] = [];
  const socket = createDroppableSocket({
    WebSocket: FakeSocket as unknown as typeof WebSocket,
    CloseEvent,
    Event,
    dispatchEvent: (event) => events.push(event as Event) > 0,
  });
  /** Opens a socket as Convex's client does, setting its handlers after it's made. */
  function dial() {
    const made = new socket.SocketClass('ws://convex') as unknown as FakeSocket;
    const onclose = vi.fn<(event: Readonly<CloseEvent>) => void>();
    made.onclose = onclose;
    return { made, onclose };
  }
  return { socket, events, dial };
}

describe('createDroppableSocket', () => {
  it('tells the client its connection closed, silences it, and has the client reconnect', () => {
    const { socket, events, dial } = dropping();
    const { made, onclose } = dial();
    made.readyState = 1;
    socket.drop();

    expect(made.url).toBe('ws://convex');
    expect(onclose.mock.calls[0]![0].code).toBe(4000);
    expect(made.close).toHaveBeenCalledTimes(1);
    expect([made.onopen, made.onmessage, made.onerror, made.onclose]).toEqual(Array(4).fill(null));
    expect(events.map(({ type, isTrusted }) => [type, isTrusted])).toEqual([['online', false]]);
  });

  it('drops only the last connection, and only once', () => {
    const { socket, dial } = dropping();
    const [first, second] = [dial(), dial()];
    socket.drop();
    socket.drop();

    expect(first.onclose).not.toHaveBeenCalled();
    expect(second.onclose).toHaveBeenCalledTimes(1);
  });

  it.each([2, 3])('leaves one that’s closing or closed alone, and still reconnects', (state) => {
    const { socket, events, dial } = dropping();
    const { made, onclose } = dial();
    made.readyState = state;
    socket.drop();

    expect(onclose).not.toHaveBeenCalled();
    expect(events).toHaveLength(1);
  });

  it('asks for a connection when there has been none', () => {
    const { socket, events } = dropping();
    socket.drop();
    expect(events).toHaveLength(1);
  });

  it('says when any connection opens or is sent anything, and whether the last is still opening', () => {
    const { socket, dial } = dropping();
    expect(socket.isConnecting()).toBe(false);
    const [heard, opened] = [vi.fn<() => void>(), vi.fn<() => void>()];
    socket.onMessage(heard);
    socket.onOpen(opened);
    const [first, second] = [dial().made, dial().made];
    expect(socket.isConnecting()).toBe(true);
    second.readyState = 1;
    expect(socket.isConnecting()).toBe(false);
    first.dispatchEvent(new Event('message'));
    second.dispatchEvent(new Event('message'));
    expect([heard.mock.calls.length, opened.mock.calls.length]).toEqual([2, 0]);
    second.dispatchEvent(new Event('open'));
    second.dispatchEvent(new Event('close'));
    expect([heard.mock.calls.length, opened.mock.calls.length]).toEqual([2, 1]);
  });

  it('calls the listener once the client has the new socket', async () => {
    const { socket, dial } = dropping();
    dial();
    await Promise.resolve();
    const onDial = vi.fn<() => void>();
    socket.onDial(onDial);
    dial();
    expect(onDial).not.toHaveBeenCalled();
    await Promise.resolve();
    expect(onDial).toHaveBeenCalledTimes(1);
  });
});
