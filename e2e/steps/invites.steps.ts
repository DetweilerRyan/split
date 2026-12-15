import { expect } from '@playwright/test';

import { Then } from '../screenplay/fixtures';
import { InviteCode } from '../screenplay/questions';

Then(
  '{word} sees a code near the top of the room that the others at the table can scan to join',
  async ({ actorCalled }, person: string) => {
    await expect(actorCalled(person).answer(InviteCode)).toBeInViewport();
  },
);
