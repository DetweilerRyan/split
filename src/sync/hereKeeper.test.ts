import { describe, expect, it, vi } from 'vitest';

import { fakeScheduler } from '@/utils/scheduler.testing';

import { hereKeeper } from './hereKeeper';

/** A keeper whose server answers only when the test says so. */
function keeping() {
  const scheduler = fakeScheduler();
  const onError = vi.fn<(error: unknown) => void>();
  const answers: { readonly ok: () => void; readonly fail: (error: Error) => void }[] = [];
  const said: string[] = [];
  const keeper = hereKeeper('nobody', {
    say: (person) => {
      said.push(person);
      return new Promise((resolve, reject) => answers.push({ ok: resolve, fail: reject }));
    },
    scheduler,
    onError,
  });
  /** Answers the last thing said, and lets the keeper act on it. */
  async function answer(error?: Error) {
    if (error === undefined) answers.at(-1)!.ok();
    else answers.at(-1)!.fail(error);
    await new Promise((resolve) => setTimeout(resolve));
  }
  return { keeper, scheduler, onError, said, answer };
}

describe('hereKeeper', () => {
  it('says so at once, and again 10 s after each answer', async () => {
    const { scheduler, said, answer } = keeping();
    expect(said).toEqual(['nobody']);
    scheduler.advance(60_000);
    expect(said).toHaveLength(1);
    await answer();
    scheduler.advance(9_999);
    expect(said).toHaveLength(1);
    scheduler.advance(1);
    expect(said).toHaveLength(2);
  });

  it('says who it is at once, and then every time', async () => {
    const { keeper, scheduler, said, answer } = keeping();
    await answer();
    keeper.as('Ana');
    await answer();
    scheduler.advance(10_000);
    expect(said).toEqual(['nobody', 'Ana', 'Ana']);
  });

  it('holds what it has to say until the last answer, then says only the latest, once', async () => {
    const { keeper, said, answer } = keeping();
    keeper.as('Ana');
    keeper.now();
    keeper.as('Bob');
    expect(said).toEqual(['nobody']);
    await answer();
    expect(said).toEqual(['nobody', 'Bob']);
    await answer();
    expect(said).toHaveLength(2);
  });

  it('waits a whole 10 s after being asked to say so now', async () => {
    const { keeper, scheduler, said, answer } = keeping();
    await answer();
    scheduler.advance(4_000);
    keeper.now();
    await answer();
    scheduler.advance(9_999);
    expect(said).toHaveLength(2);
    expect(scheduler.pending()).toBe(1);
  });

  it('says nothing while paused, and at once when told to say so now, or who it is', async () => {
    const { keeper, scheduler, said, answer } = keeping();
    await answer();
    void keeper.pause();
    scheduler.advance(60_000);
    expect(said).toHaveLength(1);
    keeper.now();
    expect(said).toHaveLength(2);
    await answer();
    scheduler.advance(10_000);
    expect(said).toHaveLength(3);

    // Paused while the server is yet to answer: nothing follows the answer.
    void keeper.pause();
    await answer();
    scheduler.advance(60_000);
    expect(said).toHaveLength(3);
    keeper.as('Ana');
    expect(said).toEqual(['nobody', 'nobody', 'nobody', 'Ana']);
    await answer();
    scheduler.advance(10_000);
    expect(said).toHaveLength(5);
  });

  it('reports a failure, and tries again after 10 s', async () => {
    const { scheduler, onError, said, answer } = keeping();
    await answer(new Error('refused'));
    expect(onError).toHaveBeenCalledExactlyOnceWith(new Error('refused'));
    scheduler.advance(10_000);
    expect(said).toHaveLength(2);
  });

  it('says nothing more once stopped, whether it was waiting or being answered', async () => {
    const waiting = keeping();
    await waiting.answer();
    await waiting.keeper.stop();
    waiting.scheduler.advance(60_000);
    expect(waiting.said).toHaveLength(1);

    const answered = keeping();
    answered.keeper.as('Ana');
    const stopped = vi.fn<() => void>();
    void answered.keeper.stop().then(stopped);
    await new Promise((resolve) => setTimeout(resolve));
    // It settles only once the server has answered what was already said.
    expect(stopped).not.toHaveBeenCalled();
    await answered.answer();
    expect(stopped).toHaveBeenCalledTimes(1);
    // Nothing is left waiting to say so again.
    expect(answered.scheduler.pending()).toBe(0);
    answered.scheduler.advance(60_000);
    expect(answered.said).toEqual(['nobody']);
  });
});
