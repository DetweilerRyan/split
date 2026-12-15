import type { DataTable } from 'playwright-bdd';

import { Given, Then, When } from '../screenplay/fixtures';
import { expect } from '../screenplay/matchers';
import { NamesInOrder, PeopleOnTheReceipt } from '../screenplay/questions';
import {
  ChangeToAnother,
  Claim,
  GetTheConnectionBack,
  HearTheyWereRemoved,
  JoinHereWithNewName,
  JoinRoomWithNewName,
  LoseTheConnection,
  OpenRoomLinkFrom,
  RemoveFromTheReceipt,
} from '../screenplay/tasks';

Given(
  '{word} joined the receipt room {word} created with a new name, {string}',
  async ({ actorCalled }, person: string, assistant: string, name: string) => {
    await actorCalled(person).attemptsTo(JoinRoomWithNewName(actorCalled(assistant), name));
  },
);

Given(
  '{word} opened the room link {word} was given, then lost the connection',
  async ({ actorCalled }, person: string, assistant: string) => {
    await actorCalled(person).attemptsTo(
      OpenRoomLinkFrom(actorCalled(assistant)),
      LoseTheConnection,
    );
  },
);

Given(
  '{word} joined the receipt room {word} created with a new name, {string}, without a connection',
  async ({ actorCalled }, person: string, _assistant: string, name: string) => {
    // The room is already open on the phone, which can't open a link again without a connection.
    await actorCalled(person).attemptsTo(JoinHereWithNewName(name));
  },
);

Given(
  '{word} claimed {string} without a connection while {word} removed {string}, then got the connection back',
  async ({ actorCalled }, person: string, item: string, remover: string, removed: string) => {
    const claimer = actorCalled(person);
    await claimer.attemptsTo(LoseTheConnection, Claim(item));
    await actorCalled(remover).attemptsTo(RemoveFromTheReceipt(removed));
    await claimer.attemptsTo(GetTheConnectionBack, HearTheyWereRemoved);
  },
);

When(
  '{word} changes who they are on the receipt to another {string}',
  async ({ actorCalled }, person: string, name: string) => {
    await actorCalled(person).attemptsTo(ChangeToAnother(name));
  },
);

When("{word}'s phone gets its connection back", async ({ actorCalled }, person: string) => {
  await actorCalled(person).attemptsTo(GetTheConnectionBack);
});

When(
  '{word} removes/removed {string} from the people on the receipt',
  async ({ actorCalled }, person: string, name: string) => {
    await actorCalled(person).attemptsTo(RemoveFromTheReceipt(name));
  },
);

Then(
  '{word} sees the people on the receipt in this order:',
  async ({ actorCalled }, person: string, table: DataTable) => {
    await expect(actorCalled(person).answer(PeopleOnTheReceipt)).toHaveText([
      ...NamesInOrder(table.hashes()),
    ]);
  },
);

Then(
  '{word} sees {string} and {string} among the people on the receipt',
  async ({ actorCalled }, person: string, name: string, other: string) => {
    await expect(actorCalled(person).answer(PeopleOnTheReceipt)).toListEachOnce([name, other]);
  },
);

// Which of two people who joined at the same moment is listed first depends on how their joins
// merge, so this checks only that both phones list everyone alike.
Then(
  '{word} sees the people on the receipt in the same order as {word}',
  async ({ actorCalled }, person: string, other: string) => {
    await expect(actorCalled(person).answer(PeopleOnTheReceipt)).toListTheSameAs(
      actorCalled(other).answer(PeopleOnTheReceipt),
    );
  },
);
