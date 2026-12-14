import { expect } from '@playwright/test';
import type { DataTable } from 'playwright-bdd';
import { Then, When } from '../screenplay/fixtures';
import {
  FacesOnShare,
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
  WaitForTheOthersToBeHeard,
  otherPhoneOf,
} from '../screenplay/tasks';

Then(
  '{word} is asked who they are, joining {string}',
  async ({ actorCalled }, person: string, receipt: string) => {
    await expect(actorCalled(person).answer(JoiningScreen)).toContainText(receipt);
  },
);

Then('{word} sees no items until joining', async ({ actorCalled }, person: string) => {
  await expect(actorCalled(person).answer(ItemRows)).toHaveCount(0);
});

When(
  '{word} joins the receipt room {word} created on another phone',
  async ({ actorCalled }, person: string, assistant: string) => {
    await actorCalled(otherPhoneOf(person)).attemptsTo(
      OpenRoomLinkFrom(actorCalled(assistant)),
      JoinAs(person),
    );
  },
);

When(
  '{word} joins the receipt room {word} created with a new name, {string}',
  async ({ actorCalled }, person: string, assistant: string, name: string) => {
    await actorCalled(person).attemptsTo(
      OpenRoomLinkFrom(actorCalled(assistant)),
      JoinWithNewName(name),
    );
  },
);

When(
  '{word} joins the receipt room {word} created as a different {string}, told apart as {string}',
  async ({ actorCalled }, person: string, assistant: string, name: string, apart: string) => {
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

Then(
  '{word} hears that no one else is here',
  async ({ actorCalled, othersBrowsingBesides }, person: string) => {
    const actor = actorCalled(person);
    await actor.attemptsTo(WaitForTheOthersToBeHeard(othersBrowsingBesides(person)));
    // Share's faces follow who's here at once, while the status waits for a change to settle, so the
    // faces show a newcomer counted in time, and the status says what a screen reader hears.
    await expect(actor.answer(FacesOnShare)).toHaveCount(0);
    await expect(actor.answer(RoomStatus)).toHaveText('Only you here');
  },
);

Then('{word} is in the room as {word}', async ({ actorCalled }, person: string, name: string) => {
  await expect(actorCalled(person).answer(YouInTheBar(name))).toBeVisible();
});

Then(
  '{word} is in the room as {word} on that phone',
  async ({ actorCalled }, person: string, name: string) => {
    await expect(actorCalled(otherPhoneOf(person)).answer(YouInTheBar(name))).toBeVisible();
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
