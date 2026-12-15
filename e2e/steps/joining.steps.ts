import { expect } from '@playwright/test';
import type { DataTable } from 'playwright-bdd';

import { Given, Then, When } from '../screenplay/fixtures';
import {
  FacesOnShare,
  IsThatYouQuestion,
  ItemRows,
  JoiningScreen,
  NameToChoose,
  NamesOf,
  NamesToChoose,
  RememberedNameQuestion,
  RoomStatus,
  ShownIfSomeoneElse,
  TotalsFor,
  YouInTheBar,
} from '../screenplay/questions';
import {
  AgreeToJoinAs,
  JoinAnotherRoomAs,
  JoinAs,
  JoinAsAnother,
  JoinWithName,
  JoinWithNewName,
  JoinWithNewNameInstead,
  OpenRoomLinkFrom,
  type Remembering,
  SayTheyAreThe,
  SeeEveryoneHere,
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
  '{word} joins/joined the receipt room {word} created as another {string}',
  async ({ actorCalled }, person: string, assistant: string, name: string) => {
    await actorCalled(person).attemptsTo(
      OpenRoomLinkFrom(actorCalled(assistant)),
      JoinAsAnother(name),
    );
  },
);

Then(
  '{word} is told that joining as another {string} shows them as {string}',
  async ({ actorCalled }, person: string, _name: string, shown: string) => {
    await expect(actorCalled(person).answer(ShownIfSomeoneElse)).toHaveText(
      `If you're someone else, you'll show as ${shown}.`,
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

Then('{word} is in the room as {name}', async ({ actorCalled }, person: string, name: string) => {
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
    await expect(actorCalled(person).answer(IsThatYouQuestion(name))).toBeVisible();
  },
);

/** The assistant who made the room a person joined before this scenario's, by which one it was. */
function assistantAt(person: string, which: 'another' | 'a third'): string {
  return `the assistant at ${person}'s ${which === 'another' ? 'other' : 'third'} table`;
}

Given(
  '{word} (then )joined another receipt room as {string}, {remembering}',
  async ({ actorCalled }, person: string, name: string, remembering: Remembering) => {
    await actorCalled(person).attemptsTo(
      JoinAnotherRoomAs(actorCalled(assistantAt(person, 'another')), name, remembering),
    );
  },
);

Given(
  '{word} then joined a third receipt room as {string}, {remembering}',
  async ({ actorCalled }, person: string, name: string, remembering: Remembering) => {
    await actorCalled(person).attemptsTo(
      JoinAnotherRoomAs(actorCalled(assistantAt(person, 'a third')), name, remembering),
    );
  },
);

Given('{word} joined as {string}', async ({ actorCalled }, person: string, name: string) => {
  await actorCalled(person).attemptsTo(
    OpenRoomLinkFrom(actorCalled('Claude')),
    JoinWithName(actorCalled('Claude'), name),
  );
});

Then(
  '{word} is asked whether to join as {string}',
  async ({ actorCalled }, person: string, name: string) => {
    await expect(actorCalled(person).answer(RememberedNameQuestion)).toHaveAccessibleName(
      `Join as ${name}?`,
    );
  },
);

When('{word} agrees to join as {string}', async ({ actorCalled }, person: string, name: string) => {
  await actorCalled(person).attemptsTo(
    OpenRoomLinkFrom(actorCalled('Claude')),
    AgreeToJoinAs(name),
  );
});

When(
  "{word} says they're the {string} on the receipt",
  async ({ actorCalled }, person: string, name: string) => {
    await actorCalled(person).attemptsTo(
      OpenRoomLinkFrom(actorCalled('Claude')),
      SayTheyAreThe(name),
    );
  },
);

When(
  '{word} joins with a new name, {string}, instead of {string}',
  async ({ actorCalled }, person: string, name: string, remembered: string) => {
    await actorCalled(person).attemptsTo(
      OpenRoomLinkFrom(actorCalled('Claude')),
      JoinWithNewNameInstead(name, remembered),
    );
  },
);

Then(
  "{word} doesn't see {string} among the people on the receipt",
  async ({ actorCalled, othersBrowsingBesides }, person: string, name: string) => {
    const actor = actorCalled(person);
    // Everyone else here has joined, so whatever name they joined with has arrived.
    await actor.attemptsTo(SeeEveryoneHere(othersBrowsingBesides(person)));
    await expect(actor.answer(TotalsFor(name))).toHaveCount(0);
  },
);
