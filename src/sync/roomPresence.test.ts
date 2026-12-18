import { describe, expect, it, vi } from 'vitest';

import { personIdFor } from '@/domain/receipt/roomSnapshot.testing';
import { fakeScheduler } from '@/utils/scheduler.testing';

import { fakePage } from './phoneSignals.testing';
import { joinRoomPresence, peopleOn } from './roomPresence';

const ana = personIdFor('Ana');

function present() {
  const fake = fakePage();
  const scheduler = fakeScheduler();
  const onError = vi.fn<(error: unknown) => void>();
  const did: string[] = [];
  const link = { connected: true, connecting: false };
  const server = {
    sayHere: (phone: string, person: string | null) => {
      did.push(`say ${phone} ${person === ana ? 'Ana' : String(person)}`);
      return Promise.resolve();
    },
    leave: vi.fn(async (phone: string) => {
      did.push(`leave ${phone}`);
      return Promise.resolve();
    }),
    isConnected: () => link.connected,
    isConnecting: () => link.connecting,
    hurry: () => void did.push('hurry'),
    drop: () => void did.push('drop'),
  };
  const deps = { server, page: fake.page, scheduler, onError };
  const presence = joinRoomPresence({ phone: 'p', person: null }, deps);
  /** What was done since last asked, once the server has answered. */
  async function done() {
    await new Promise((resolve) => setTimeout(resolve));
    return did.splice(0);
  }
  return { ...fake, scheduler, onError, server, link, presence, done };
}

describe('joinRoomPresence', () => {
  it('says the phone is here at once, every 5 s, and as who it is once they join', async () => {
    const { scheduler, presence, done } = present();
    expect(await done()).toEqual(['say p null']);
    scheduler.advance(5_000);
    expect(await done()).toEqual(['say p null']);
    presence.as(ana);
    expect(await done()).toEqual(['say p Ana']);
  });

  it('replaces the connection when the phone is back online', async () => {
    const { send, done } = present();
    await done();
    send('online');
    expect(await done()).toEqual(['hurry', 'drop', 'say p null']);
  });

  it('only checks the connection when the network changes, since the old one may still work', async () => {
    const { send, connection, done } = present();
    await done();
    connection.type = 'cellular';
    send('change');
    expect(await done()).toEqual(['hurry', 'say p null']);
  });

  it('checks the connection on waking, and replaces one that’s down', async () => {
    const { send, link, done } = present();
    await done();
    send('visibilitychange');
    expect(await done()).toEqual(['hurry', 'say p null']);
    link.connected = false;
    link.connecting = true;
    send('visibilitychange');
    // One that's still opening is left to.
    expect(await done()).toEqual(['hurry', 'say p null']);
    link.connecting = false;
    send('visibilitychange');
    expect(await done()).toEqual(['hurry', 'drop', 'say p null']);
  });

  it('checks on a touch, but not within 2 s of the last check', async () => {
    const { send, scheduler, done } = present();
    await done();
    send('pointerdown');
    expect(await done()).toEqual(['say p null']);
    scheduler.advance(1_999);
    send('pointerdown');
    expect(await done()).toEqual([]);
    scheduler.advance(1);
    send('pointerdown');
    // No `hurry`: tapping would otherwise start its wait over and over, and never find silence.
    expect(await done()).toEqual(['say p null']);
  });

  it('leaves as the page closes, and comes back if the back button brings it back', async () => {
    const { send, done } = present();
    await done();
    send('pagehide');
    expect(await done()).toEqual(['leave p']);
    send('pageshow', { persisted: true });
    expect(await done()).toEqual(['hurry', 'say p null']);
  });

  it('leaves and follows nothing once stopped', async () => {
    const { scheduler, presence, listening, done } = present();
    await done();
    presence.stop();
    scheduler.advance(60_000);
    expect(await done()).toEqual(['leave p']);
    expect(listening()).toBe(0);
  });

  it('leaves only once the server has answered what it last said, which would put it back', async () => {
    const { presence, server, done } = present();
    await done();
    const { promise: answered, resolve: answer } = Promise.withResolvers<undefined>();
    server.sayHere = async (phone: string) => {
      await answered;
      await server.leave.getMockImplementation()?.(`after-say-${phone}`);
    };
    presence.as(ana);
    presence.stop();
    expect(await done()).toEqual([]);
    answer(undefined);
    expect(await done()).toEqual(['leave after-say-p', 'leave p']);
  });

  it('reports leaving that fails', async () => {
    const { send, server, onError, done } = present();
    server.leave.mockRejectedValueOnce(new Error('offline'));
    send('pagehide');
    await done();
    expect(onError).toHaveBeenCalledExactlyOnceWith(new Error('offline'));
  });
});

describe('peopleOn', () => {
  it('gives each person once, and counts the phones nobody has joined on', () => {
    const here = [
      { phone: 'a', person: 'ana' },
      { phone: 'b', person: null },
      { phone: 'c', person: 'bob' },
      { phone: 'd', person: 'ana' },
    ];
    expect(peopleOn(here, 'b')).toEqual({ people: ['ana', 'bob'], unnamed: 1 });
  });

  it('gives nothing until this phone is on the list, which may be old', () => {
    expect(peopleOn([], 'b')).toBeNull();
    expect(peopleOn([{ phone: 'a', person: 'ana' }], 'b')).toBeNull();
  });
});
