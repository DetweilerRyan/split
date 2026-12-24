import { describe, expect, it, vi } from 'vitest';

import { fakeScheduler } from '@/utils/scheduler.testing';

import { type PresenceServer, keepHere } from './roomPresence';

type Listed = { readonly userId: string; readonly online: boolean };

/** A room's list on a server, which a test fills by hand. `offline` holds heartbeats back. */
function fakeServer() {
  const watchers = new Map<string, (list: readonly Listed[]) => void>();
  const held: (() => void)[] = [];
  const net = { offline: false, fails: false, roomToken: 'room token' };
  const heartbeats: {
    readonly userId: string;
    readonly sessionId: string;
    readonly interval: number;
  }[] = [];
  const disconnected: string[] = [];

  const server: PresenceServer = {
    heartbeat: async (phone) => {
      heartbeats.push(phone);
      if (net.offline) await new Promise<void>((resolve) => held.push(resolve));
      if (net.fails) throw new Error('failed');
      return { roomToken: net.roomToken, sessionToken: `session of ${phone.sessionId}` };
    },
    watch(roomToken, onList) {
      watchers.set(roomToken, onList);
      return () => watchers.delete(roomToken);
    },
    disconnect: async (sessionToken) => {
      disconnected.push(sessionToken);
      return net.fails ? Promise.reject(new Error('failed')) : Promise.resolve();
    },
  };

  function lists(roomToken: string, list: readonly Listed[]): void {
    watchers.get(roomToken)?.(list);
  }

  function online(): void {
    net.offline = false;
    for (const release of held.splice(0)) release();
  }

  return {
    server,
    net,
    heartbeats,
    disconnected,
    watched: () => [...watchers.keys()],
    lists,
    online,
  };
}

/** Ana's phone kept on the list of a room on `server`, with a heartbeat every 10 seconds. */
function kept(server: PresenceServer) {
  const scheduler = fakeScheduler();
  const onOnline = vi.fn<(userIds: readonly string[]) => void>();
  const stop = keepHere(
    server,
    { userId: 'ana', intervalMs: 10_000 },
    { scheduler, randomUUID: () => 'phone 1' },
    onOnline,
  );
  return { scheduler, onOnline, stop };
}

/** Lets every call already started finish. */
async function settled(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0));
}

describe('a phone in a room', () => {
  it('says so at once, and again at each interval', async () => {
    const { server, heartbeats } = fakeServer();
    const { scheduler } = kept(server);
    await settled();
    expect(heartbeats).toEqual([{ userId: 'ana', sessionId: 'phone 1', interval: 10_000 }]);

    scheduler.advance(10_000);
    await settled();
    scheduler.advance(9999);
    await settled();

    expect(heartbeats).toHaveLength(2);
  });

  it('hears who is online, leaving out whoever has left', async () => {
    const { server, lists } = fakeServer();
    const { onOnline } = kept(server);
    await settled();

    lists('room token', [
      { userId: 'ana', online: true },
      { userId: 'bob', online: true },
      { userId: 'cy', online: false },
    ]);

    expect(onOnline).toHaveBeenLastCalledWith(['ana', 'bob']);
  });

  it('follows a new list when the server gives it another token', async () => {
    const { server, net, watched } = fakeServer();
    const { scheduler } = kept(server);
    await settled();

    net.roomToken = 'another token';
    scheduler.advance(10_000);
    await settled();

    expect(watched()).toEqual(['another token']);
  });

  it('sends one heartbeat while offline, not every one it missed', async () => {
    const { server, net, heartbeats, online } = fakeServer();
    net.offline = true;
    const { scheduler } = kept(server);

    scheduler.advance(60_000);
    await settled();
    expect(heartbeats).toHaveLength(1);

    online();
    await settled();
    scheduler.advance(10_000);
    await settled();

    expect(heartbeats).toHaveLength(2);
  });

  it('tries again at the next interval after a heartbeat fails', async () => {
    const { server, net, heartbeats, watched } = fakeServer();
    net.fails = true;
    const { scheduler } = kept(server);
    await settled();
    expect(watched()).toEqual([]);

    net.fails = false;
    scheduler.advance(10_000);
    await settled();

    expect(heartbeats).toHaveLength(2);
    expect(watched()).toEqual(['room token']);
  });

  it('says it left, and stops, once stopped', async () => {
    const { server, heartbeats, disconnected, watched } = fakeServer();
    const { scheduler, stop } = kept(server);
    await settled();

    stop();
    scheduler.advance(60_000);
    await settled();

    expect(disconnected).toEqual(['session of phone 1']);
    expect(watched()).toEqual([]);
    expect(heartbeats).toHaveLength(1);
    expect(scheduler.pending()).toBe(0);
  });

  it('says it left when stopped before its first heartbeat was answered', async () => {
    const { server, net, disconnected, watched, online } = fakeServer();
    net.offline = true;
    const { stop } = kept(server);

    stop();
    online();
    await settled();

    expect(disconnected).toEqual(['session of phone 1']);
    expect(watched()).toEqual([]);
  });

  it("stops quietly when it can't say it left", async () => {
    const { server, net } = fakeServer();
    const { stop } = kept(server);
    await settled();
    net.fails = true;

    stop();

    await expect(settled()).resolves.toBeUndefined();
  });
});
