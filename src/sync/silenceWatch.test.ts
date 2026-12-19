import { describe, expect, it, vi } from 'vitest';

import { fakeScheduler } from '@/utils/scheduler.testing';

import { silenceWatch } from './silenceWatch';

/** A watch whose waits are exactly what they're set to, unless `random` says otherwise. */
function watching(random = 0) {
  const scheduler = fakeScheduler();
  const onSilence = vi.fn<() => void>();
  const held = { now: false, opening: false };
  const watch = silenceWatch({
    scheduler,
    random: () => random,
    isHeld: () => held.now,
    isOpening: () => held.opening,
    onSilence,
  });
  /** A request, and how to answer it. */
  function request() {
    const { promise, resolve: answer, reject: fail } = Promise.withResolvers<string>();
    return { watched: watch.during(promise), answer, fail };
  }
  /** A request the server answers after `ms`. */
  async function answeredAfter(ms: number) {
    const { watched, answer } = request();
    scheduler.advance(ms);
    answer('hello');
    await watched;
  }
  return { scheduler, onSilence, held, watch, request, answeredAfter };
}

describe('silenceWatch', () => {
  it('says nothing while requests are answered in time, or none is waiting', async () => {
    const { scheduler, onSilence, request } = watching();
    const { watched, answer } = request();
    scheduler.advance(2_999);
    answer('hello');
    expect(await watched).toBe('hello');
    scheduler.advance(60_000);
    expect(onSilence).not.toHaveBeenCalled();
    expect(scheduler.pending()).toBe(0);
  });

  it('says so after 3 s without an answer, then after waits that double up to 30 s', () => {
    const { scheduler, onSilence, request } = watching();
    void request();
    [3, 6, 12, 24, 30, 30].forEach((seconds, index) => {
      scheduler.advance(seconds * 1_000 - 1);
      expect(onSilence).toHaveBeenCalledTimes(index);
      scheduler.advance(1);
      expect(onSilence).toHaveBeenCalledTimes(index + 1);
    });
  });

  it('waits afresh each time the server sends anything, however long a request has waited', () => {
    const { scheduler, onSilence, watch, request } = watching();
    void request();
    for (let sent = 0; sent < 10; sent++) {
      scheduler.advance(2_999);
      watch.heard();
    }
    expect(onSilence).not.toHaveBeenCalled();
    scheduler.advance(3_000);
    expect(onSilence).toHaveBeenCalledTimes(1);
  });

  it('ignores what the server sends while no request waits', () => {
    const { scheduler, watch } = watching();
    watch.heard();
    expect(scheduler.pending()).toBe(0);
  });

  it('leaves a slow connection be: it waits twice as long as the slowest of the last four answers', async () => {
    const { scheduler, onSilence, watch, request, answeredAfter } = watching();
    // The first request is taken for a dead connection's. The one that replaces it opens after
    // 3.2 s, and answers 3.2 s after that.
    const { watched, answer } = request();
    scheduler.advance(3_000);
    expect(onSilence).toHaveBeenCalledTimes(1);
    scheduler.advance(3_200);
    watch.heard();
    scheduler.advance(3_200);
    answer('hello');
    await watched;
    for (let asked = 0; asked < 3; asked++) await answeredAfter(3_200);
    expect(onSilence).toHaveBeenCalledTimes(1);

    // The slowest of the last four took 6.4 s, from when the connection started over.
    void request();
    scheduler.advance(12_799);
    expect(onSilence).toHaveBeenCalledTimes(1);
    scheduler.advance(1);
    expect(onSilence).toHaveBeenCalledTimes(2);
  });

  it('waits 3 s again once four quick answers have followed the slow ones', async () => {
    const { scheduler, onSilence, request, answeredAfter } = watching();
    await answeredAfter(2_900);
    for (let asked = 0; asked < 3; asked++) await answeredAfter(100);
    void request();
    scheduler.advance(5_799);
    expect(onSilence).not.toHaveBeenCalled();
    scheduler.advance(1);
    expect(onSilence).toHaveBeenCalledTimes(1);

    const quick = watching();
    await quick.answeredAfter(2_900);
    for (let asked = 0; asked < 4; asked++) await quick.answeredAfter(100);
    void quick.request();
    quick.scheduler.advance(3_000);
    expect(quick.onSilence).toHaveBeenCalledTimes(1);
  });

  it('doesn’t count the time a request spent on a connection since replaced, or before a hurry', async () => {
    const { scheduler, onSilence, request } = watching();
    // A dead connection is noticed after 3 s, and its replacement answers 0.2 s later.
    const first = request();
    scheduler.advance(3_200);
    first.answer('hello');
    await first.watched;
    expect(onSilence).toHaveBeenCalledTimes(1);
    // So the next dead connection is noticed after 3 s too, not after twice 3.2 s.
    const second = request();
    scheduler.advance(2_999);
    expect(onSilence).toHaveBeenCalledTimes(1);
    scheduler.advance(1);
    expect(onSilence).toHaveBeenCalledTimes(2);
    second.answer('hello');
    await second.watched;

    // A request that waited 20 s offline is answered 0.1 s after the phone says it's back.
    const held = watching();
    held.held.now = true;
    const waited = held.request();
    held.scheduler.advance(20_000);
    held.held.now = false;
    held.watch.hurry();
    held.scheduler.advance(100);
    waited.answer('hello');
    await waited.watched;
    void held.request();
    held.scheduler.advance(3_000);
    expect(held.onSilence).toHaveBeenCalledTimes(1);
  });

  it('never waits over 30 s, however slow an answer was', async () => {
    const { scheduler, onSilence, held, request, answeredAfter } = watching();
    held.now = true;
    await answeredAfter(100_000);
    held.now = false;
    void request();
    scheduler.advance(29_999);
    expect(onSilence).not.toHaveBeenCalled();
    scheduler.advance(1);
    expect(onSilence).toHaveBeenCalledTimes(1);
  });

  it('counts a failure as an answer', async () => {
    const { scheduler, onSilence, request } = watching();
    const [first, second] = [request(), request()];
    void second.watched.catch(() => undefined);
    scheduler.advance(2_000);
    first.fail(new Error('refused'));
    await expect(first.watched).rejects.toThrow('refused');
    scheduler.advance(3_999);
    expect(onSilence).not.toHaveBeenCalled();
    scheduler.advance(1);
    expect(onSilence).toHaveBeenCalledTimes(1);
  });

  it('says nothing while silence is expected, and doesn’t wait longer for it', () => {
    const { scheduler, onSilence, held, request } = watching();
    held.now = true;
    void request();
    scheduler.advance(20_000);
    expect(onSilence).not.toHaveBeenCalled();
    held.now = false;
    scheduler.advance(3_000);
    expect(onSilence).toHaveBeenCalledTimes(1);
  });

  it('forgets slow answers and waits 3 s again once hurried, and nothing when no request waits', async () => {
    const { scheduler, onSilence, watch, request, answeredAfter } = watching();
    watch.hurry();
    expect(scheduler.pending()).toBe(0);
    await answeredAfter(2_900);
    void request();
    scheduler.advance(1_000);
    watch.hurry();
    scheduler.advance(2_999);
    expect(onSilence).not.toHaveBeenCalled();
    scheduler.advance(1);
    expect(onSilence).toHaveBeenCalledTimes(1);
    expect(scheduler.pending()).toBe(1);
  });

  it.each([
    [0, 3_000],
    [0.999, 3_599],
  ])(
    'spreads each wait, never short of it, so phones don’t all retry at once: drawing %d waits %d ms',
    (drawn, ms) => {
      const { scheduler, onSilence, request } = watching(drawn);
      void request();
      scheduler.advance(ms - 1);
      expect(onSilence).not.toHaveBeenCalled();
      scheduler.advance(1);
      expect(onSilence).toHaveBeenCalledTimes(1);
    },
  );

  it('gives a connection that’s opening at least 10 s, since nothing arrives until it has', () => {
    const { scheduler, onSilence, held, watch, request } = watching();
    void request();
    scheduler.advance(3_000);
    expect(onSilence).toHaveBeenCalledTimes(1);
    // The connection that replaces it is opening. The wait would be 6 s.
    held.opening = true;
    watch.startedOver();
    scheduler.advance(9_999);
    expect(onSilence).toHaveBeenCalledTimes(1);
    scheduler.advance(1);
    expect(onSilence).toHaveBeenCalledTimes(2);
    // Twice 6 s is over 10 s.
    scheduler.advance(11_999);
    expect(onSilence).toHaveBeenCalledTimes(2);
    scheduler.advance(1);
    expect(onSilence).toHaveBeenCalledTimes(3);
  });

  it('waits only 3 s for one that’s opening once the phone says its network changed, until it hears', () => {
    const { scheduler, onSilence, held, watch, request } = watching();
    held.opening = true;
    void request();
    watch.hurry();
    scheduler.advance(3_000);
    expect(onSilence).toHaveBeenCalledTimes(1);
    // Something arrived, so the next one that opens gets its 10 s again.
    watch.heard();
    scheduler.advance(9_999);
    expect(onSilence).toHaveBeenCalledTimes(1);
    scheduler.advance(1);
    expect(onSilence).toHaveBeenCalledTimes(2);
  });

  it('waits afresh, and counts answers from then, when the connection starts over', async () => {
    const { scheduler, onSilence, watch, request } = watching();
    const first = request();
    scheduler.advance(2_900);
    // As when a pass it waited 2.9 s for has come: the request is only now sent.
    watch.startedOver();
    scheduler.advance(2_900);
    expect(onSilence).not.toHaveBeenCalled();
    first.answer('hello');
    await first.watched;
    // It took 2.9 s since then, not 5.8 s, so the wait is 5.8 s.
    void request();
    scheduler.advance(5_799);
    expect(onSilence).not.toHaveBeenCalled();
    scheduler.advance(1);
    expect(onSilence).toHaveBeenCalledTimes(1);
  });

  it('waits at least twice as long as the connection took to open', () => {
    const { scheduler, onSilence, held, watch, request } = watching();
    held.opening = true;
    void request();
    watch.dialled();
    scheduler.advance(3_400);
    held.opening = false;
    watch.opened();
    // The first answer on this link takes as long again, which is over 3 s.
    scheduler.advance(6_799);
    expect(onSilence).not.toHaveBeenCalled();
    scheduler.advance(1);
    expect(onSilence).toHaveBeenCalledTimes(1);

    // One that opened fast leaves a longer wait as it was.
    watch.dialled();
    scheduler.advance(100);
    watch.opened();
    scheduler.advance(13_599);
    expect(onSilence).toHaveBeenCalledTimes(1);
    scheduler.advance(1);
    expect(onSilence).toHaveBeenCalledTimes(2);
  });

  it('counts how long a connection took to open from when it was dialled, though a pass came since', () => {
    const { scheduler, onSilence, held, watch, request } = watching();
    held.opening = true;
    void request();
    watch.dialled();
    scheduler.advance(4_000);
    // The pass it waited for came, a second before the connection opened.
    watch.startedOver();
    scheduler.advance(1_000);
    held.opening = false;
    watch.opened();
    // It took 5 s to open, so the wait is 10 s, not the 3 s that 1 s would leave.
    scheduler.advance(9_999);
    expect(onSilence).not.toHaveBeenCalled();
    scheduler.advance(1);
    expect(onSilence).toHaveBeenCalledTimes(1);
  });

  it('starts no wait when the connection starts over with nothing asked', () => {
    const { scheduler, watch } = watching();
    watch.startedOver();
    expect(scheduler.pending()).toBe(0);
  });

  it('says nothing more once stopped, even for a request made after', () => {
    const { scheduler, onSilence, watch, request } = watching();
    void request();
    watch.stop();
    void request();
    watch.heard();
    watch.hurry();
    scheduler.advance(60_000);
    expect(onSilence).not.toHaveBeenCalled();
    expect(scheduler.pending()).toBe(0);
  });
});
