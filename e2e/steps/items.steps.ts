import { expect } from '@playwright/test';
import type { DataTable } from 'playwright-bdd';

import { Then, When } from '../screenplay/fixtures';
import { ItemRow, ItemRows, UnclaimedLines } from '../screenplay/questions';
import { Claim, JoinAsThemselves, OpenRoomLinkFrom, RemoveItem } from '../screenplay/tasks';

When('{word} claims/claimed {string}', async ({ actorCalled }, person: string, item: string) => {
  await actorCalled(person).attemptsTo(Claim(item));
});

When(
  '{word} claims/claimed {string} in the room {word} created',
  async ({ actorCalled }, person: string, item: string, assistant: string) => {
    await actorCalled(person).attemptsTo(
      OpenRoomLinkFrom(actorCalled(assistant)),
      JoinAsThemselves,
      Claim(item),
    );
  },
);

When(
  '{word} removes {string} from the receipt',
  async ({ actorCalled }, person: string, item: string) => {
    await actorCalled(person).attemptsTo(RemoveItem(item));
  },
);

Then(
  '{word} sees the items, unclaimed, at these prices on joining the receipt room {word} created:',
  async ({ actorCalled }, person: string, assistant: string, table: DataTable) => {
    const actor = actorCalled(person);
    await actor.attemptsTo(OpenRoomLinkFrom(actorCalled(assistant)), JoinAsThemselves);
    await expect(actor.answer(ItemRows)).toHaveText(UnclaimedLines(table.hashes()));
  },
);

Then(
  '{word} sees {string} claimed by one person',
  async ({ actorCalled }, person: string, item: string) => {
    await expect(actorCalled(person).answer(ItemRow(item))).toContainText('Solo');
  },
);

Then(
  '{word} sees {string} split at {string}',
  async ({ actorCalled }, person: string, item: string, share: string) => {
    await expect(actorCalled(person).answer(ItemRow(item))).toContainText(share);
  },
);
