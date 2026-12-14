import { expect } from '@playwright/test';
import type { DataTable } from 'playwright-bdd';
import { Then, When } from '../screenplay/fixtures';
import {
  IsThatYouQuestion,
  ItemRows,
  JoiningScreen,
  NameToChoose,
  NamesOf,
  NamesToChoose,
  RoomStatus,
  TotalsFor,
  YouInTheBar,
} from '../screenplay/questions';
import {
  JoinAs,
  JoinAsADifferent,
  JoinWithNewName,
  OpenRoomLinkFrom,
  otherPhoneOf,
} from '../screenplay/tasks';

// The joining feature's rooms are all the one Claude created in its background, so its steps
// don't repeat whose link it was.
const assistant = 'Claude';

Then(
  '{word} is asked who they are, joining {string}',
  async ({ actorCalled }, person: string, receipt: string) => {
    await expect(actorCalled(person).answer(JoiningScreen)).toContainText(receipt);
  },
);

Then('{word} sees no items until joining', async ({ actorCalled }, person: string) => {
  await expect(actorCalled(person).answer(ItemRows)).toHaveCount(0);
});

When('{word} joins/joined as {string}', async ({ actorCalled }, person: string, name: string) => {
  await actorCalled(person).attemptsTo(OpenRoomLinkFrom(actorCalled(assistant)), JoinAs(name));
});

When(
  '{word} joins as {string} on another phone',
  async ({ actorCalled }, person: string, name: string) => {
    await actorCalled(otherPhoneOf(person)).attemptsTo(
      OpenRoomLinkFrom(actorCalled(assistant)),
      JoinAs(name),
    );
  },
);

When(
  '{word} joins with a new name, {string}',
  async ({ actorCalled }, person: string, name: string) => {
    await actorCalled(person).attemptsTo(
      OpenRoomLinkFrom(actorCalled(assistant)),
      JoinWithNewName(name),
    );
  },
);

When(
  '{word} joins as a different {string}, told apart as {string}',
  async ({ actorCalled }, person: string, name: string, apart: string) => {
    await actorCalled(person).attemptsTo(
      OpenRoomLinkFrom(actorCalled(assistant)),
      JoinAsADifferent(name, apart),
    );
  },
);

When(
  '{word} opens the room link {word} was given again',
  async ({ actorCalled }, person: string, from: string) => {
    await actorCalled(person).attemptsTo(OpenRoomLinkFrom(actorCalled(from)));
  },
);

/**
 * How long, at most, the others take to hear a phone that has just opened the room: the room's
 * status waits 2 s for a change to settle before saying it (`statusSettlesMs` in
 * `RoomView.root.tsx`), and the phone is seen a moment after the receipt arrives on it.
 */
const HEARD_WITHIN_MS = 3000;

Then('{word} hears that no one else is here', async ({ actorCalled }, person: string) => {
  const actor = actorCalled(person);
  const status = actor.answer(RoomStatus);
  // Hearing no one is only true once a phone that just opened would have been heard, so the
  // status is checked again after that long.
  await expect(status).toHaveText('Only you here');
  await actor.page.waitForTimeout(HEARD_WITHIN_MS);
  await expect(status).toHaveText('Only you here');
});

Then('{word} is in the room as {word}', async ({ actorCalled }, person: string, name: string) => {
  await expect(actorCalled(person).answer(YouInTheBar)).toHaveAccessibleName(name);
});

Then(
  '{word} is in the room as {word} on that phone',
  async ({ actorCalled }, person: string, name: string) => {
    await expect(actorCalled(otherPhoneOf(person)).answer(YouInTheBar)).toHaveAccessibleName(name);
  },
);

Then(
  '{word} sees {string} among the people on the receipt',
  async ({ actorCalled }, person: string, name: string) => {
    await expect(actorCalled(person).answer(TotalsFor(name))).toBeVisible();
  },
);

Then(
  '{word} sees the people on the receipt:',
  async ({ actorCalled }, person: string, table: DataTable) => {
    const names = actorCalled(person).answer(NamesToChoose);
    const expected = NamesOf(table.hashes());
    await expect(names).toHaveCount(expected.length);
    for (const [index, name] of expected.entries()) {
      await expect(names.nth(index)).toHaveAccessibleName(name);
    }
  },
);

Then(
  '{word} sees {string} marked as here now',
  async ({ actorCalled }, person: string, name: string) => {
    await expect(actorCalled(person).answer(NameToChoose(name))).toHaveAccessibleName(
      `${name}, here now`,
    );
  },
);

Then(
  "{word} is asked whether they're the {string} on the receipt",
  async ({ actorCalled }, person: string, name: string) => {
    await expect(actorCalled(person).answer(IsThatYouQuestion)).toHaveAccessibleName(
      `There's already a ${name} on this receipt. Is that you?`,
    );
  },
);
