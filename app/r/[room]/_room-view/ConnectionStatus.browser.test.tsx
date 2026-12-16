import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-react';

import type { WhoIsHereLetIn } from '@/domain/receipt/roomSnapshot';
import { fakeScheduler } from '@/utils/scheduler.testing';

import { ConnectionStatus } from './ConnectionStatus';

const SETTLES_MS = 2000;
const online: WhoIsHereLetIn = { status: 'online', here: [] };
const reconnecting: WhoIsHereLetIn = { status: 'reconnecting', here: [] };
const offline: WhoIsHereLetIn = { status: 'offline', wereHere: [] };

/** The status under a bar, first `whoIsHere`, showing reconnecting when `showsReconnecting` asks. */
async function renderStatus(whoIsHere: WhoIsHereLetIn, showsReconnecting: boolean) {
  const scheduler = fakeScheduler();
  const screen = await render(
    <ConnectionStatus
      whoIsHere={whoIsHere}
      scheduler={scheduler}
      statusSettlesMs={SETTLES_MS}
      showsReconnecting={showsReconnecting}
    />,
  );
  return {
    scheduler,
    strip: () => screen.getByTestId('offline-strip').element(),
    /** Shows `next`, then lets the time `ms` pass. */
    become: async (next: WhoIsHereLetIn, ms = 0) => {
      await screen.rerender(
        <ConnectionStatus
          whoIsHere={next}
          scheduler={scheduler}
          statusSettlesMs={SETTLES_MS}
          showsReconnecting={showsReconnecting}
        />,
      );
      scheduler.advance(ms);
    },
  };
}

/** Whether the strip is unfolded. */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the DOM's own element, whose classes it reads.
function unfolded(strip: Element) {
  return strip.classList.contains('grid-rows-[1fr]');
}

describe('ConnectionStatus', () => {
  it('says nothing in the strip while reconnecting under the room’s bar, which shows it otherwise', async () => {
    const { strip, become } = await renderStatus(online, false);
    await become(reconnecting, SETTLES_MS);
    await expect.poll(() => unfolded(strip())).toBe(false);
  });

  it('says it’s reconnecting once that has lasted, where it’s asked to', async () => {
    const { strip, become } = await renderStatus(online, true);
    await become(reconnecting, SETTLES_MS);
    await expect.poll(() => unfolded(strip())).toBe(true);
    expect(strip()).toHaveTextContent('Reconnecting.');
  });

  it('says nothing of a drop too brief to last', async () => {
    const { strip, become } = await renderStatus(online, true);
    await become(reconnecting, SETTLES_MS - 1);
    await become(online, SETTLES_MS);
    expect(unfolded(strip())).toBe(false);
  });

  it('says it’s offline once offline, in place of reconnecting', async () => {
    const { strip, become } = await renderStatus(reconnecting, true);
    await become(offline);
    await expect.poll(() => strip().textContent).toContain('Offline.');
    expect(unfolded(strip())).toBe(true);
  });

  it('keeps its words as it folds away', async () => {
    const { strip, become } = await renderStatus(reconnecting, true);
    await become(online, SETTLES_MS);
    await expect.poll(() => unfolded(strip())).toBe(false);
    expect(strip()).toHaveTextContent('Reconnecting.');
  });
});
