import { describe, expect, it, vi } from 'vitest';

import { fakeScheduler } from '@/utils/scheduler.testing';

import { silenceWatch } from './silenceWatch';

function watching() {
  const scheduler = fakeScheduler();
  const onSilence = vi.fn<() => void>();
  return { scheduler, onSilence, watch: silenceWatch({ scheduler, onSilence }) };
}

/** A request, and how to answer it. */
function request() {
  const { promise, resolve: answer, reject: fail } = Promise.withResolvers<string>();
  return { promise, answer, fail };
}

describe('silenceWatch', () => {
  it('says nothing while requests are answered in time, or none is waiting', async () => {
    const { scheduler, onSilence, watch } = watching();
    const { promise, answer } = request();
    const watched = watch.during(promise);
    scheduler.advance(2_999);
    answer('hello');
    expect(await watched).toBe('hello');
    scheduler.advance(60_000);
    expect(onSilence).not.toHaveBeenCalled();
    expect(scheduler.pending()).toBe(0);
  });

  it('says so after 3 s without an answer, then after waits that double up to 30 s', () => {
    const { scheduler, onSilence, watch } = watching();
    void watch.during(request().promise);
    [3, 6, 12, 24, 30, 30].forEach((seconds, index) => {
      scheduler.advance(seconds * 1_000 - 1);
      expect(onSilence).toHaveBeenCalledTimes(index);
      scheduler.advance(1);
      expect(onSilence).toHaveBeenCalledTimes(index + 1);
    });
  });

  it('starts over at 3 s after any answer, a failure too, while others wait', async () => {
    const { scheduler, onSilence, watch } = watching();
    const [first, second] = [request(), request()];
    const failed = watch.during(first.promise);
    void watch.during(second.promise);
    scheduler.advance(8_000);
    expect(onSilence).toHaveBeenCalledTimes(1);
    first.fail(new Error('refused'));
    await expect(failed).rejects.toThrow('refused');
    scheduler.advance(2_999);
    expect(onSilence).toHaveBeenCalledTimes(1);
    scheduler.advance(1);
    expect(onSilence).toHaveBeenCalledTimes(2);
  });

  it('waits only 3 s again once hurried, and nothing when no request waits', () => {
    const { scheduler, onSilence, watch } = watching();
    watch.hurry();
    expect(scheduler.pending()).toBe(0);
    void watch.during(request().promise);
    scheduler.advance(10_000);
    expect(onSilence).toHaveBeenCalledTimes(2);
    watch.hurry();
    scheduler.advance(3_000);
    expect(onSilence).toHaveBeenCalledTimes(3);
    expect(scheduler.pending()).toBe(1);
  });

  it('says nothing more once stopped', () => {
    const { scheduler, onSilence, watch } = watching();
    void watch.during(request().promise);
    watch.stop();
    scheduler.advance(60_000);
    expect(onSilence).not.toHaveBeenCalled();
  });
});
