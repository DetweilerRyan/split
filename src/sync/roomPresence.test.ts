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
  /** What was done over `ms`, a second at a time, with each thing said answered at once. */
  async function during(ms: number) {
    const all: string[] = [];
    for (let passed = 0; passed < ms; passed += 1_000) {
      scheduler.advance(1_000);
      all.push(...(await done()));
    }
    return all;
  }
  return { ...fake, scheduler, onError, server, link, presence, done, during };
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

  it('goes quiet once the page has been hidden for 2 minutes, and speaks at once when it shows', async () => {
    const { scheduler, send, document, done, during } = present();
    await done();
    document.hidden = true;
    send('visibilitychange');
    expect(await during(119_000)).toHaveLength(23);
    expect(await during(600_000)).toEqual([]);
    document.hidden = false;
    send('visibilitychange');
    expect(await done()).toEqual(['hurry', 'say p null']);
    scheduler.advance(5_000);
    expect(await done()).toEqual(['say p null']);
  });

  it('stays if the page shows again within 2 minutes, however often it hides', async () => {
    const { send, document, done, during } = present();
    await done();
    for (let hidden = 0; hidden < 3; hidden++) {
      document.hidden = true;
      send('visibilitychange');
      await during(100_000);
      document.hidden = false;
      send('visibilitychange');
    }
    await done();
    expect(await during(300_000)).toHaveLength(60);
  });

  it('leaves and follows nothing once stopped', async () => {
    const { scheduler, send, document, presence, listening, done } = present();
    await done();
    document.hidden = true;
    send('visibilitychange');
    presence.stop();
    scheduler.advance(600_000);
    expect(await done()).toEqual(['leave p']);
    expect(listening()).toBe(0);
    expect(scheduler.pending()).toBe(0);
  });

  it('leaves after a second without the last answer, which a closed connection never gives', async () => {
    const { scheduler, presence, server, done } = present();
    await done();
    server.sayHere = () => new Promise(() => undefined);
    presence.as(ana);
    presence.stop();
    scheduler.advance(999);
    expect(await done()).toEqual([]);
    scheduler.advance(1);
    expect(await done()).toEqual(['leave p']);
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
      { phone: 'b', person: null, mine: true },
      { phone: 'a', person: 'ana', mine: false },
      { phone: 'c', person: 'bob', mine: false },
      { phone: 'd', person: 'ana', mine: false },
    ];
    expect(peopleOn(here)).toEqual({ people: ['ana', 'bob'], unnamed: 1 });
  });

  it('gives nothing until this phone is on the list, which may be old', () => {
    expect(peopleOn([])).toBeNull();
    // Another holder's phone, even one under this phone's id, isn't this phone.
    expect(peopleOn([{ phone: 'b', person: 'ana', mine: false }])).toBeNull();
  });
});
