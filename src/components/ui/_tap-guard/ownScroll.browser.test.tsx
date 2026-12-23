import { describe, expect, it, onTestFinished } from 'vitest';
import { render } from 'vitest-browser-react';

import { fakeScheduler } from '@/utils/scheduler.testing';

import { followOwnScroll } from './ownScroll';

// Which keys and pointers steer, where the guard's own tests don't reach. What the guard does with
// the person's own scroll is in ../tapGuard.browser.test.tsx.
describe('followOwnScroll', () => {
  /**
   * A button and a field on a page taller than the screen, following whose each scroll is. Once the
   * test ends, the page scrolls back, and only then loses its height, so the scroll's event reaches
   * the page within this test, and the next sees no scroll it didn't make.
   */
  async function following() {
    const screen = await render(
      <div>
        <button>Copy the total</button>
        <input aria-label="Note" />
      </div>,
    );
    const height = document.createElement('div');
    height.style.height = '4000px';
    document.body.append(height);
    const whose: ('theirs' | 'the page’s')[] = [];
    const own = followOwnScroll(document, fakeScheduler(), (_, theirs) => {
      whose.push(theirs ? 'theirs' : 'the page’s');
    });
    /** Scrolls the page by `by` pixels at once, and says whose scroll the rule took it for. */
    async function scrolls(by = 5) {
      const heard = whose.length;
      document.documentElement.scrollBy({ top: by, behavior: 'instant' });
      await expect.poll(() => whose.length).toBeGreaterThan(heard);
      return whose.at(-1);
    }
    onTestFinished(async () => {
      // A page not scrolled has nothing to scroll back, and would send no event.
      if (window.scrollY !== 0) await scrolls(-window.scrollY);
      own.stop();
      height.remove();
    });
    return { screen, scrolls };
  }

  /** A key going down, as the browser sends it. */
  function key(name: string) {
    return new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true });
  }

  it('counts a scroll of the page just after ArrowDown on the page', async () => {
    const { scrolls } = await following();
    document.body.dispatchEvent(key('ArrowDown'));
    expect(await scrolls()).toBe('theirs');
  });

  it('doesn’t count a scroll of the page after Space is pressed on a button', async () => {
    const { screen, scrolls } = await following();
    screen.getByRole('button', { name: 'Copy the total' }).element().dispatchEvent(key(' '));
    expect(await scrolls()).toBe('the page’s');
  });

  it('doesn’t count a scroll of the page after a mouse’s pointer is cancelled', async () => {
    const { scrolls } = await following();
    document.body.dispatchEvent(
      new PointerEvent('pointercancel', { bubbles: true, pointerType: 'mouse' }),
    );
    expect(await scrolls()).toBe('the page’s');
  });

  it('doesn’t count a scroll of the page after ArrowDown in a field', async () => {
    const { screen, scrolls } = await following();
    screen.getByRole('textbox', { name: 'Note' }).element().dispatchEvent(key('ArrowDown'));
    expect(await scrolls()).toBe('the page’s');
  });

  it('doesn’t count a scroll of the page after a key the page handled', async () => {
    const { scrolls } = await following();
    // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a DOM event.
    function handled(event: Event) {
      event.preventDefault();
    }
    document.body.addEventListener('keydown', handled);
    onTestFinished(() => document.body.removeEventListener('keydown', handled));
    document.body.dispatchEvent(key('ArrowDown'));
    expect(await scrolls()).toBe('the page’s');
  });
});
