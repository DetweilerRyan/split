import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-react';

import { RoomFull } from './RoomFull';

describe('RoomFull', () => {
  it('says the room is full, how many phones it holds, and to come back when someone leaves', async () => {
    const screen = await render(<RoomFull config={{ mostPhones: 10 }} />);
    const notice = screen.getByRole('region', { name: 'This room is full' });
    await expect
      .element(notice.getByRole('heading', { level: 1 }))
      .toHaveTextContent('This room is full');
    await expect
      .element(notice.getByRole('paragraph'))
      .toHaveTextContent(
        'Up to 10 phones can be in a room at once. Open the room link again when someone leaves.',
      );
  });
});
