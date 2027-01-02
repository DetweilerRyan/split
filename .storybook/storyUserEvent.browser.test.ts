import { expect, it, onTestFinished, vi } from 'vitest';

import { guardTaps } from '@/components/ui/tapGuard.testing';
import { fakeScheduler } from '@/utils/scheduler.testing';

import { storyUserEvent } from './storyUserEvent';

/** A page guarded as a story's is, on a clock the test moves on, and the `userEvent` its story has. */
function story() {
  const clock = fakeScheduler();
  const { settled } = guardTaps(clock);
  return { clock, settled, userEvent: storyUserEvent(clock) };
}

/** Shows a button on the page, and listens for its clicks. */
function showButton(name: string) {
  const button = document.createElement('button');
  button.textContent = name;
  const onClick = vi.fn();
  button.addEventListener('click', onClick);
  document.body.append(button);
  onTestFinished(() => button.remove());
  return { button, onClick };
}

it('taps a button that has just appeared once it takes taps, and not before', async () => {
  const { clock, settled, userEvent } = story();
  const { button, onClick } = showButton('Save');
  const tapped = userEvent.click(button);
  await settled();
  clock.advance(499);
  await settled();
  expect(onClick).not.toHaveBeenCalled();
  clock.advance(1);
  await tapped;
  expect(onClick).toHaveBeenCalledOnce();
});

it('fails, naming what it was to tap, when that takes no tap for 5 seconds', async () => {
  const { button, onClick } = showButton('Save');
  const dialog = document.createElement('dialog');
  document.body.append(dialog);
  onTestFinished(() => dialog.remove());
  dialog.showModal();
  const { clock, userEvent } = story();
  const tapped = userEvent.click(button);
  const failed = expect(tapped).rejects.toThrow(
    '"Save" took no tap within 5000 ms. Until then it was moving, hidden or covered.',
  );
  clock.advance(5000);
  await failed;
  expect(onClick).not.toHaveBeenCalled();
});
