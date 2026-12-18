import { describe, expect, it, vi } from 'vitest';

import { type RoomPassDeps, roomPassKeeper } from './roomPassKeeper';

const issued = { status: 'issued', token: 'the pass' } as const;

/** Each wait is exactly what it's set to. */
function random() {
  return 0;
}

/** A scheduler whose waits to ask again end at once, each told to `note`. A time limit never ends. */
function retrying(note: (ms: number) => void) {
  return {
    after: (ms: number, done: () => void) => {
      if (ms === 10_000) return () => undefined;
      note(ms);
      queueMicrotask(done);
      return () => undefined;
    },
  };
}

/** A keeper whose waits end at once, and what it waited. */
function keeper(askForPass: RoomPassDeps['askForPass']) {
  const waits: number[] = [];
  const onError = vi.fn<(error: unknown) => void>();
  const clock = vi.fn<() => number>().mockReturnValue(0);
  // The first wait of each try is the 10 s an answer may take: it's left to run out unanswered.
  const pass = roomPassKeeper({
    askForPass,
    newAbort: () => new AbortController(),
    scheduler: retrying((ms) => waits.push(ms)),
    clock,
    random,
    onError,
  });
  return { waits, onError, clock, pass };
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
    expect([pass.hasExpired(), pass.isWaiting()]).toEqual([true, false]);
    const first = pass.next();
    expect(pass.isWaiting()).toBe(true);
    await first;
    expect([pass.hasExpired(), pass.isWaiting()]).toEqual([false, false]);

    clock.mockReturnValue(57_004);
    expect(pass.hasExpired()).toBe(false);
    clock.mockReturnValue(57_005);
    expect(pass.hasExpired()).toBe(true);
    await pass.next();
    expect(pass.hasExpired()).toBe(false);
  });

  it('isn’t waiting while it only renews a pass it still has', async () => {
    const { promise: answer, resolve } = Promise.withResolvers<typeof issued>();
    const ask = vi.fn<RoomPassDeps['askForPass']>().mockResolvedValueOnce(issued);
    const { pass } = keeper(ask);
    await pass.next();
    ask.mockReturnValueOnce(answer);
    const renewed = pass.next();
    expect(pass.isWaiting()).toBe(false);
    resolve(issued);
    expect(await renewed).toBe('the pass');
  });

  it('sends its last pass with each request after the first, so a browser with no cookie keeps its id', async () => {
    const ask = vi
      .fn<RoomPassDeps['askForPass']>()
      .mockResolvedValue({ status: 'issued', token: 'the next pass' })
      .mockResolvedValueOnce(issued);
    const { pass } = keeper(ask);
    await pass.next();
    await pass.next();
    await pass.next();

    expect(ask.mock.calls.map(([{ last }]) => last)).toStrictEqual([
      null,
      'the pass',
      'the next pass',
    ]);
  });

  it('ends a request unanswered for 10 s, and one still unanswered when stopped', async () => {
    const limits: (() => void)[] = [];
    const scheduler = {
      after: (ms: number, done: () => void) => {
        if (ms === 10_000) limits.push(done);
        return () => undefined;
      },
    };
    const signals: AbortSignal[] = [];
    const pass = roomPassKeeper({
      askForPass: async ({ signal }) => {
        signals.push(signal);
        return new Promise(() => undefined);
      },
      newAbort: () => new AbortController(),
      scheduler,
      clock: () => 0,
      random,
      onError: () => undefined,
    });
    void pass.next();
    await vi.waitFor(() => expect(limits).toHaveLength(1));
    expect(signals[0]?.aborted).toBe(false);
    limits[0]?.();
    expect(signals[0]?.aborted).toBe(true);

    // The wait before it asks again never ends here, so ask afresh.
    const stoppedErrors = vi.fn<(error: unknown) => void>();
    const other = roomPassKeeper({
      askForPass: async ({ signal }) => {
        signals.push(signal);
        return new Promise(() => undefined);
      },
      newAbort: () => new AbortController(),
      scheduler,
      clock: () => 0,
      random,
      onError: stoppedErrors,
    });
    const asked = other.next();
    await vi.waitFor(() => expect(signals).toHaveLength(2));
    other.stop();
    expect(signals[1]?.aborted).toBe(true);
    expect(await asked).toBeNull();
    // Closing a room is no failure.
    expect(stoppedErrors).not.toHaveBeenCalled();
  });

  it('gives up on a request unanswered for 10 s, says so, and asks again', async () => {
    const limits: (() => void)[] = [];
    const cancelled = vi.fn<() => void>();
    const scheduler = {
      after: (ms: number, done: () => void) => {
        if (ms === 10_000) limits.push(done);
        else queueMicrotask(done);
        return cancelled;
      },
    };
    const onError = vi.fn<(error: unknown) => void>();
    const ask = vi
      .fn<RoomPassDeps['askForPass']>()
      .mockResolvedValue(issued)
      .mockReturnValueOnce(new Promise(() => undefined));
    const pass = roomPassKeeper({
      askForPass: ask,
      newAbort: () => new AbortController(),
      scheduler,
      clock: () => 0,
      random,
      onError,
    });
    const next = pass.next();
    await vi.waitFor(() => expect(limits).toHaveLength(1));
    limits[0]!();

    expect(await next).toBe('the pass');
    expect(onError).toHaveBeenCalledExactlyOnceWith(
      new Error("The room's pass wasn't given within 10 s."),
    );
    // Each request's limit is cancelled once it's answered or given up on.
    expect(cancelled).toHaveBeenCalledTimes(2);
  });

  it('spreads each wait to ask again by up to a fifth, so phones don’t all ask at once', async () => {
    const waits: number[] = [];
    const ask = vi.fn<RoomPassDeps['askForPass']>().mockResolvedValue(issued);
    ask.mockRejectedValueOnce(new Error('offline')).mockRejectedValueOnce(new Error('offline'));
    const pass = roomPassKeeper({
      askForPass: ask,
      newAbort: () => new AbortController(),
      scheduler: retrying((ms) => waits.push(ms)),
      clock: () => 0,
      random: () => 0.5,
      onError: vi.fn(),
    });
    await pass.next();
    expect(waits).toEqual([1_100, 2_200]);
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
        if (ms !== 10_000) waits.push({ ms, end });
        return () => undefined;
      },
    };
    const ask = vi.fn<RoomPassDeps['askForPass']>().mockRejectedValue(new Error('offline'));
    const pass = roomPassKeeper({
      askForPass: ask,
      newAbort: () => new AbortController(),
      scheduler,
      clock: () => 0,
      random,
      onError: vi.fn(),
    });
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
    // Nor does it begin a wait that nothing would end.
    expect(waits).toEqual([]);
  });

  it('stops waiting to ask again as soon as it is stopped', async () => {
    const cancelled = vi.fn<() => void>();
    const after = vi.fn<() => () => void>().mockReturnValue(cancelled);
    const ask = vi.fn<RoomPassDeps['askForPass']>().mockRejectedValue(new Error('offline'));
    const pass = roomPassKeeper({
      askForPass: ask,
      newAbort: () => new AbortController(),
      scheduler: { after },
      clock: () => 0,
      random,
      onError: vi.fn(),
    });
    const next = pass.next();
    // The request's time limit, then the wait to ask again.
    await vi.waitFor(() => expect(after).toHaveBeenCalledTimes(2));
    expect(cancelled).toHaveBeenCalledTimes(1);
    pass.stop();
    expect(await next).toBeNull();
    expect(cancelled).toHaveBeenCalledTimes(2);
    expect(ask).toHaveBeenCalledTimes(1);
  });
});
