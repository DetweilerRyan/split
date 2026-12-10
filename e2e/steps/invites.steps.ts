import { expect } from '@playwright/test';
import { Then } from '../screenplay/fixtures';
import { InviteCode, InviteCodeDrawing, InviteToScan } from '../screenplay/questions';

Then(
  '{word} sees a code near the top of the room that the others at the table can scan to join',
  async ({ actorCalled }, person: string) => {
    await expect(actorCalled(person).answer(InviteCode)).toBeInViewport();
  },
);

Then('{word} sees the code drawn', async ({ actorCalled }, person: string) => {
  await expect(actorCalled(person).answer(InviteCodeDrawing)).toHaveAttribute('d', /\S/);
});

Then(
  '{word} reads {string} near the top of the room, offering a bigger code to scan',
  async ({ actorCalled }, person: string, text: string) => {
    await expect(actorCalled(person).answer(InviteToScan(text))).toBeInViewport();
  },
);
