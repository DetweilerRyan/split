import { expect } from '@playwright/test';
import type { DataTable } from 'playwright-bdd';
import { Given, Then, When } from '../screenplay/fixtures';
import {
  NamesInOrder,
  NamesListed,
  PeopleOnTheReceipt,
  PersonOnTheReceipt,
} from '../screenplay/questions';
import {
  GetTheConnectionBack,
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
  '{word} and {word} see the people on the receipt in the same order',
  async ({ actorCalled }, person: string, other: string) => {
    const [one, two] = [actorCalled(person), actorCalled(other)];
    // Which of two people who joined at the same moment is listed first depends on their ids, so
    // only that both are listed, and that both phones list everyone alike, is checked.
    for (const name of [person, other]) {
      await expect(one.answer(PersonOnTheReceipt(name))).toBeVisible();
    }
    const listed = await one.answer(NamesListed);
    await expect(two.answer(PeopleOnTheReceipt)).toHaveText([...listed]);
  },
);
