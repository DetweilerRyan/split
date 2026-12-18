import { describe, expect, it, vi } from 'vitest';

import { type RoomPassDeps, roomPassKeeper } from './roomPassKeeper';

const issued = { status: 'issued', token: 'the pass' } as const;

/** A keeper whose waits end at once, and what it waited. */
function keeper(askForPass: RoomPassDeps['askForPass']) {
  const waits: number[] = [];
  const onError = vi.fn<(error: unknown) => void>();
  const scheduler = {
    after: (ms: number, done: () => void) => {
      waits.push(ms);
      queueMicrotask(done);
      return () => undefined;
    },
  };
  const clock = vi.fn<() => number>().mockReturnValue(0);
  return { waits, onError, clock, pass: roomPassKeeper({ askForPass, scheduler, clock, onError }) };
}

describe('roomPassKeeper', () => {
  it('gets a new pass each time it is asked', async () => {
    const ask = vi.fn<RoomPassDeps['askForPass']>().mockResolvedValue(issued);
    const { pass } = keeper(ask);
    expect(pass.latest()).toBeNull();
    expect([await pass.next(), await pass.next()]).toEqual(['the pass', 'the pass']);
    expect(ask).toHaveBeenCalledTimes(2);
    expect(pass.latest()).toBe('the pass');
  });

  it('asks again after each failure, waiting longer up to 30 seconds, and reports each', async () => {
    const offline = new Error('offline');
    const ask = vi.fn<RoomPassDeps['askForPass']>().mockResolvedValue(issued);
    for (let failure = 0; failure < 7; failure++) ask.mockRejectedValueOnce(offline);
    const { pass, waits, onError } = keeper(ask);
    expect(await pass.next()).toBe('the pass');
    expect(waits).toEqual([1_000, 2_000, 4_000, 8_000, 16_000, 30_000, 30_000]);
    expect(onError.mock.calls).toEqual(Array(7).fill([offline]));
  });

  it('gives null and says why, without asking again, when refused for good', async () => {
    const ask = vi
      .fn<RoomPassDeps['askForPass']>()
      .mockResolvedValue({ status: 'refused', reason: 'Not a room.' });
    const { pass, onError } = keeper(ask);
    expect(await pass.next()).toBeNull();
    expect(ask).toHaveBeenCalledTimes(1);
    expect(onError).toHaveBeenCalledExactlyOnceWith(
      new Error('The room\'s pass was refused: "Not a room.".'),
    );
  });

  it('asks once for calls made at the same time', async () => {
    const ask = vi.fn<RoomPassDeps['askForPass']>().mockResolvedValue(issued);
    const { pass } = keeper(ask);
    expect(await Promise.all([pass.next(), pass.next()])).toEqual(['the pass', 'the pass']);
    expect(ask).toHaveBeenCalledTimes(1);
  });

  it('says its pass has expired 3 s before its lifetime ends, whatever the clock says now', async () => {
    const claims = btoa(JSON.stringify({ iat: 1_000, exp: 1_060 })).replace(/=+$/, '');
    const token = `head.${claims}.signature`;
    const { pass, clock } = keeper(() => Promise.resolve({ status: 'issued', token }));
    clock.mockReturnValue(5);
    // Before the first pass there's none to connect with.
    expect([pass.hasExpired(), pass.isAsking()]).toEqual([true, false]);
    const first = pass.next();
    expect(pass.isAsking()).toBe(true);
    await first;
    expect([pass.hasExpired(), pass.isAsking()]).toEqual([false, false]);

    clock.mockReturnValue(57_004);
    expect(pass.hasExpired()).toBe(false);
    clock.mockReturnValue(57_005);
    expect(pass.hasExpired()).toBe(true);
    await pass.next();
    expect(pass.hasExpired()).toBe(false);
  });

  it.each(['the pass', 'head.abcde.signature', `head.${btoa('{}')}.signature`, 'a.bm8.c'])(
    'never calls a pass expired that doesn’t say how long it lasts: %s',
    async (token) => {
      const { pass, clock } = keeper(() => Promise.resolve({ status: 'issued', token }));
      expect(await pass.next()).toBe(token);
      clock.mockReturnValue(Number.MAX_SAFE_INTEGER);
      expect(pass.hasExpired()).toBe(false);
    },
  );

  it('asks again at once when hurried, and waits only a second after that fails', async () => {
    const waits: { readonly ms: number; readonly end: () => void }[] = [];
    const scheduler = {
      after: (ms: number, end: () => void) => {
        waits.push({ ms, end });
        return () => undefined;
      },
    };
    const ask = vi.fn<RoomPassDeps['askForPass']>().mockRejectedValue(new Error('offline'));
    const pass = roomPassKeeper({ askForPass: ask, scheduler, clock: () => 0, onError: vi.fn() });
    const next = pass.next();
    for (const ms of [1_000, 2_000, 4_000]) {
      await vi.waitFor(() => expect(waits.at(-1)?.ms).toBe(ms));
      if (ms < 4_000) waits.at(-1)!.end();
    }
    pass.hurry();
    await vi.waitFor(() => expect(waits).toHaveLength(4));
    expect(waits[3]!.ms).toBe(1_000);

    ask.mockResolvedValue(issued);
    pass.hurry();
    expect(await next).toBe('the pass');
  });

  it('asks no more once stopped', async () => {
    const ask = vi.fn<RoomPassDeps['askForPass']>().mockRejectedValue(new Error('offline'));
    const { pass, waits } = keeper(ask);
    ask.mockImplementationOnce(async () => {
      pass.stop();
      return Promise.reject(new Error('offline'));
    });
    expect(await pass.next()).toBeNull();
    expect(ask).toHaveBeenCalledTimes(1);
    expect(waits).toEqual([1_000]);
  });

  it('stops waiting to ask again as soon as it is stopped', async () => {
    const cancelled = vi.fn<() => void>();
    const scheduler = { after: () => cancelled };
    const ask = vi.fn<RoomPassDeps['askForPass']>().mockRejectedValue(new Error('offline'));
    const pass = roomPassKeeper({ askForPass: ask, scheduler, clock: () => 0, onError: vi.fn() });
    const next = pass.next();
    await vi.waitFor(() => expect(ask).toHaveBeenCalledTimes(1));
    await Promise.resolve();
    pass.stop();
    expect(await next).toBeNull();
    expect(cancelled).toHaveBeenCalledTimes(1);
  });
});
