import { describe, expect, it } from 'vitest';

// oxlint-disable-next-line motion/no-real-time -- this tests the real clock itself, a few milliseconds of it, which no fake can stand in for.
import { createScheduler } from './scheduler';

// The root passes the real window, and a browser refuses a timer called as another object's
// method. So this test passes the real window too, as docs/engineering/testing/unit-testing.md says.
describe('createScheduler over the real window', () => {
  it('runs a function after a while, by a clock that has moved on by then', async () => {
    const scheduler = createScheduler(window);
    const start = scheduler.now();

    const ranAt = await new Promise<number>((resolve) => {
      scheduler.after(20, () => resolve(scheduler.now()));
    });

    expect(ranAt - start).toBeGreaterThanOrEqual(19);
  });

  it('runs nothing once cancelled', async () => {
    const scheduler = createScheduler(window);
    let ran = false;

    scheduler.after(10, () => {
      ran = true;
    })();
    await new Promise<void>((resolve) => {
      scheduler.after(30, resolve);
    });

    expect(ran).toBe(false);
  });
});
