import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { userEvent } from 'vitest/browser';

import { followSlide, untilOpen, untilStill } from '@/components/ui/Sheet.motion.testing';
import { linkHrefSchema } from '@/utils/schemas/linkHref';

import { ShareModal } from './ShareModal';

// What needs the browser's own animated scrolling, after a key.
describe('ShareModal as it moves', () => {
  it.each([
    ['Page Up', '{PageUp}'],
    ['Home', '{Home}'],
    ['Shift+Space', '{Shift>}[Space]{/Shift}'],
  ])('stays open on %s in the room’s link', async (_, presses) => {
    const onClose = vi.fn();
    const screen = await render(
      <ShareModal
        url={linkHrefSchema.parse('https://split.example/r/XhoMLXs_ShmMbgAAAAAAAwy')}
        open
        onClose={onClose}
        onGone={vi.fn()}
        onCopy={vi.fn()}
      />,
    );
    const heading = screen.getByRole('heading', { name: 'Share this room' });
    const openTop = await untilOpen(heading);
    const link = screen.getByRole('textbox', { name: 'Room link' });
    await userEvent.click(link);
    await expect.element(link).toHaveFocus();
    const slid = followSlide(heading, openTop);
    await userEvent.keyboard(presses);
    expect(await untilStill(heading)).toBe(openTop);
    expect(slid(), 'The sheet slid down on a key pressed in the link.').toBe(false);
    expect(onClose).not.toHaveBeenCalled();
  });
});
