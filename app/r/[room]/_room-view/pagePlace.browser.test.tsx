import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-react';

import { createPagePlace } from './pagePlace';

/**
 * A page taller than the screen, whose `scroll-behavior` is smooth, as the app's is, with a button
 * far down it.
 */
async function tallPage() {
  document.documentElement.style.scrollBehavior = 'smooth';
  const screen = await render(
    <div style={{ height: '5000px', paddingTop: '2000px' }}>
      <button type="button">Far down</button>
    </div>,
  );
  return { screen, places: createPagePlace({ window, document }) };
}

describe('createPagePlace', () => {
  it('returns at once to where the page was scrolled, and gives focus back to what had it', async () => {
    const { screen, places } = await tallPage();
    const far = screen.getByRole('button', { name: 'Far down' }).element();
    if (!(far instanceof HTMLElement)) throw new Error('No button');
    far.focus();
    window.scrollTo({ top: 1500, behavior: 'instant' });
    const place = places.save();

    places.toTop();
    expect(window.scrollY).toBe(0);
    far.blur();
    places.restore(place, null);

    expect(window.scrollY).toBe(1500);
    expect(document.activeElement).toBe(far);
  });

  it('gives focus to nothing that has gone from the page, and still scrolls back', async () => {
    const { screen, places } = await tallPage();
    const far = screen.getByRole('button', { name: 'Far down' }).element();
    if (!(far instanceof HTMLElement)) throw new Error('No button');
    far.focus();
    window.scrollTo({ top: 800, behavior: 'instant' });
    const place = places.save();
    far.remove();

    places.restore(place, null);

    expect(window.scrollY).toBe(800);
    expect(document.activeElement).toBe(document.body);
  });
});
