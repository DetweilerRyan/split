import { expect } from '@playwright/test';
import { Then } from '../screenplay/fixtures';
import { DrawnInviteCode, InviteToScan, ShareInvitingTheTable } from '../screenplay/questions';

Then(
  '{word} sees a code near the top of the room that the others at the table can scan to join',
  async ({ actorCalled }, person: string) => {
    await expect(actorCalled(person).answer(DrawnInviteCode)).toBeInViewport();
  },
);

Then(
  '{word} reads {string} near the top of the room, offering a bigger code to scan',
  async ({ actorCalled }, person: string, text: string) => {
    await expect(actorCalled(person).answer(InviteToScan(text))).toBeInViewport();
  },
);

Then(
  '{word} sees Share invite the table, as no one else is here',
  async ({ actorCalled }, person: string) => {
    await expect(actorCalled(person).answer(ShareInvitingTheTable)).toHaveAccessibleName(
      'Share. Invite the table. Connected, only you here',
    );
  },
);
