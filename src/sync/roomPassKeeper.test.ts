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
  return { waits, onError, pass: roomPassKeeper({ askForPass, scheduler, onError }) };
}

describe('roomPassKeeper', () => {
  it('gets a new pass each time it is asked', async () => {
    const ask = vi.fn<RoomPassDeps['askForPass']>().mockResolvedValue(issued);
    const { pass } = keeper(ask);
    expect([await pass.next(), await pass.next()]).toEqual(['the pass', 'the pass']);
    expect(ask).toHaveBeenCalledTimes(2);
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
});
