import { describe, expect, it, onTestFinished } from 'vitest';
import { commands } from 'vitest/browser';

import { renderCard } from './InviteCard.testing';

describe('InviteCard', () => {
  it('animates the change, and changes at once with reduced motion', async () => {
    const { screen } = await renderCard();
    const form = screen
      .getByRole('button', { name: 'Hide invite' })
      .element()
      .closest('.duration-300');
    expect(getComputedStyle(form ?? document.body).transitionDuration).toBe('0.3s');

    await commands.emulateReducedMotion(true);
    onTestFinished(() => commands.emulateReducedMotion(false));
    expect(getComputedStyle(form ?? document.body).transitionProperty).toBe('none');
  });
});
