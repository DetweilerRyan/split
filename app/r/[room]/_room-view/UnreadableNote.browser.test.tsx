import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-react';

import { UnreadableNote } from './UnreadableNote';

describe('UnreadableNote', () => {
  it.each(['website', 'phone number', 'date'])('says it can’t read this %s', async (what) => {
    const screen = await render(<UnreadableNote what={what} />);
    await expect
      .element(screen.getByText(`Can't read this ${what}`, { exact: true }))
      .toBeVisible();
  });
});
