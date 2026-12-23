import { describe, expect, it, vi } from 'vitest';

import { personIdFor } from '@/domain/receipt/roomSnapshot.testing';
import { fakeScheduler } from '@/utils/scheduler.testing';

import { fakePage } from './phoneSignals.testing';
import { joinRoomPresence, peopleOn } from './roomPresence';

const ana = personIdFor('Ana');

function present({ hidden = false } = {}) {
  const fake = fakePage();
  fake.document.hidden = hidden;
  const scheduler = fakeScheduler();
  const onError = vi.fn<(error: unknown) => void>();
  const did: string[] = [];
  const link = { connected: true, connecting: false };
  const server = {
    sayHere: (phone: string, person: string | null) => {
      did.push(`say ${phone} ${person === ana ? 'Ana' : String(person)}`);
      return Promise.resolve();
    },
    sayAway: vi.fn(async (phone: string) => {
      did.push(`away ${phone}`);
      return Promise.resolve();
    }),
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
  it('says the phone is here at once, every 10 s, and as who it is once they join', async () => {
    const { scheduler, presence, done } = present();
    expect(await done()).toEqual(['say p null']);
    scheduler.advance(9_999);
    expect(await done()).toEqual([]);
    scheduler.advance(1);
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

  it('says once that it’s away when the page is hidden, then nothing until it shows', async () => {
    const { scheduler, send, document, done, during } = present();
    await done();
    document.hidden = true;
    send('visibilitychange');
    expect(await done()).toEqual(['away p']);
    expect(await during(600_000)).toEqual([]);
    document.hidden = false;
    send('visibilitychange');
    expect(await done()).toEqual(['hurry', 'say p null']);
    scheduler.advance(10_000);
    expect(await done()).toEqual(['say p null']);
  });

  it('stays away while hidden, whatever the phone says of its network', async () => {
    const { send, document, connection, done, during } = present();
    await done();
    document.hidden = true;
    send('visibilitychange');
    await done();
    // A laptop that wakes with the tab in the background hears each of these.
    send('online');
    connection.type = 'cellular';
    send('change');
    send('pointerdown');
    expect(await done()).toEqual(['hurry', 'drop', 'hurry']);
    expect(await during(600_000)).toEqual([]);
  });

  it('says it’s away only after the answer to what it last said, which would undo it', async () => {
    const { send, document, server, presence, done } = present();
    await done();
    const { promise: answered, resolve: answer } = Promise.withResolvers<undefined>();
    const said = server.sayHere;
    server.sayHere = async (phone, person) => {
      await answered;
      await said(phone, person);
    };
    presence.as(ana);
    document.hidden = true;
    send('visibilitychange');
    expect(await done()).toEqual([]);
    answer(undefined);
    expect(await done()).toEqual(['say p Ana', 'away p']);
  });

  it('says nothing of being away if the page shows again before the last answer', async () => {
    const { send, document, server, presence, done } = present();
    await done();
    const { promise: answered, resolve: answer } = Promise.withResolvers<undefined>();
    const said = server.sayHere;
    server.sayHere = async (phone, person) => {
      await answered;
      await said(phone, person);
    };
    presence.as(ana);
    document.hidden = true;
    send('visibilitychange');
    document.hidden = false;
    send('visibilitychange');
    answer(undefined);
    expect((await done()).filter((each) => each.startsWith('away'))).toEqual([]);
  });

  it('stays away when the browser wakes a page that’s still hidden', async () => {
    const { send, document, done, during } = present();
    await done();
    document.hidden = true;
    send('visibilitychange');
    await done();
    // As a browser does that unfreezes a page in the background, or brings one back hidden.
    send('resume');
    send('pageshow', { persisted: true });
    expect(await done()).toEqual([]);
    expect(await during(60_000)).toEqual([]);
  });

  it('says it’s away when it wakes hidden without having been told it was', async () => {
    const { send, document, done, during } = present();
    await done();
    document.hidden = true;
    send('resume');
    expect(await done()).toEqual(['away p']);
    expect(await during(60_000)).toEqual([]);
  });

  it('says it’s here once, then away, when the page opens hidden', async () => {
    const { done, during } = present({ hidden: true });
    expect(await done()).toEqual(['say p null', 'away p']);
    expect(await during(60_000)).toEqual([]);
  });

  it('stays away when a hidden page says who it is', async () => {
    const { presence, done, during } = present({ hidden: true });
    await done();
    presence.as(ana);
    expect(await done()).toEqual(['say p Ana', 'away p']);
    expect(await during(60_000)).toEqual([]);
  });

  it('reports saying it’s away that fails', async () => {
    const { send, document, server, onError, done } = present();
    await done();
    server.sayAway.mockRejectedValueOnce(new Error('offline'));
    document.hidden = true;
    send('visibilitychange');
    await done();
    expect(onError).toHaveBeenCalledExactlyOnceWith(new Error('offline'));
  });

  it('leaves and follows nothing once stopped', async () => {
    const { scheduler, send, document, presence, listening, done } = present();
    await done();
    document.hidden = true;
    send('visibilitychange');
    presence.stop();
    scheduler.advance(600_000);
    // Stopped before the last answer came, so it never says it's away.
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
      { phone: 'b', person: null, mine: true, away: false },
      { phone: 'a', person: 'ana', mine: false, away: false },
      { phone: 'c', person: 'bob', mine: false, away: false },
      { phone: 'd', person: 'ana', mine: false, away: false },
    ];
    expect(peopleOn(here)).toEqual({ people: ['ana', 'bob'], away: [], unnamed: 1 });
  });

  it('says a person is away only when every phone they’re on is', () => {
    const here = [
      { phone: 'b', person: null, mine: true, away: false },
      { phone: 'a', person: 'ana', mine: false, away: true },
      { phone: 'c', person: 'bob', mine: false, away: true },
      { phone: 'd', person: 'ana', mine: false, away: false },
    ];
    expect(peopleOn(here)).toEqual({ people: ['ana', 'bob'], away: ['bob'], unnamed: 1 });
  });

  it('gives nothing until this phone is on the list, which may be old', () => {
    expect(peopleOn([])).toBeNull();
    // Another holder's phone, even one under this phone's id, isn't this phone.
    expect(peopleOn([{ phone: 'b', person: 'ana', mine: false, away: false }])).toBeNull();
  });
});
