import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { userEvent } from 'vitest/browser';

import { RoomLink, RoomLinkContext } from './RoomLink';

const HREF = '/r/AAAAAAAAAAAAAAAAAAAAAAA/people';

async function renderLink() {
  const follow = vi.fn<(href: string) => void>();
  // Records whether the browser would follow the link itself, which the test stops.
  const followedByTheBrowser = vi.fn<(prevented: boolean) => void>();
  const screen = await render(
    // oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- only listens to clicks that bubble from the link, to see whether the link stopped the browser.
    <div
      onClick={(event) => {
        followedByTheBrowser(event.defaultPrevented);
        event.preventDefault();
      }}
    >
      <RoomLinkContext value={follow}>
        <RoomLink href={HREF}>People</RoomLink>
      </RoomLinkContext>
    </div>,
  );
  return { link: screen.getByRole('link', { name: 'People' }), follow, followedByTheBrowser };
}

describe('RoomLink', () => {
  it('follows a plain click in the room, so the browser loads nothing', async () => {
    const { link, follow, followedByTheBrowser } = await renderLink();
    await expect.element(link).toHaveAttribute('href', HREF);
    await userEvent.click(link);
    expect(follow).toHaveBeenCalledExactlyOnceWith(HREF);
    expect(followedByTheBrowser).toHaveBeenCalledExactlyOnceWith(true);
  });

  it.each(['Control', 'Meta', 'Shift', 'Alt'] as const)(
    'leaves a click with %s held, for a new tab or window, to the browser',
    async (key) => {
      const { link, follow, followedByTheBrowser } = await renderLink();
      await userEvent.click(link, { modifiers: [key] });
      expect(follow).not.toHaveBeenCalled();
      expect(followedByTheBrowser).toHaveBeenCalledExactlyOnceWith(false);
    },
  );

  it('is an ordinary link where no room provides how to follow it', async () => {
    const screen = await render(<RoomLink href={HREF}>People</RoomLink>);
    await expect
      .element(screen.getByRole('link', { name: 'People' }))
      .toHaveAttribute('href', HREF);
  });
});
