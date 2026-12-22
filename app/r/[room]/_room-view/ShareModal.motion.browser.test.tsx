import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { userEvent } from 'vitest/browser';

import { followSlide, untilOpen, untilStill } from '@/components/ui/Sheet.motion.testing';

import { ShareModal } from './ShareModal';

/** A page three screens tall and more, with the share sheet over it once it's shared. */
function TallPage({ shared, onClose }: { readonly shared: boolean; readonly onClose: () => void }) {
  return (
    <div className="h-[4000px]">
      {shared && (
        <ShareModal
          url="https://split.example/r/XhoMLXs_ShmMbgAAAAAAAwy"
          open
          onClose={onClose}
          onGone={vi.fn()}
          onCopy={vi.fn()}
        />
      )}
    </div>
  );
}

// What needs the browser's own animated scrolling, after a key.
describe('ShareModal as it moves', () => {
  it.each([
    ['Page Up', '{PageUp}'],
    ['Home', '{Home}'],
    ['Shift+Space', '{Shift>}[Space]{/Shift}'],
  ])(
    'stays open on %s in the room’s link, and leaves the page behind still',
    async (_, presses) => {
      const onClose = vi.fn();
      const screen = await render(<TallPage shared={false} onClose={onClose} />);
      window.scrollTo({ top: 1500, behavior: 'instant' });
      await screen.rerender(<TallPage shared onClose={onClose} />);
      const heading = screen.getByRole('heading', { name: 'Share this room' });
      const openTop = await untilOpen(heading);
      const link = screen.getByRole('textbox', { name: 'Room link' });
      await userEvent.click(link);
      await expect.element(link).toHaveFocus();
      expect(window.scrollY).toBe(1500);
      const slid = followSlide(heading, openTop);
      await userEvent.keyboard(presses);
      expect(await untilStill(heading)).toBe(openTop);
      expect(slid(), 'The sheet slid down on a key pressed in the link.').toBe(false);
      expect(onClose).not.toHaveBeenCalled();
      expect(window.scrollY, 'The key scrolled the page behind the sheet.').toBe(1500);
    },
  );
});
