import { expect } from '@playwright/test';
import { Given, Then, When } from '../screenplay/fixtures';
import {
  ConnectionStatus,
  ControlsInReach,
  InviteCard,
  InviteCode,
  MenuItem,
  PaidAt,
  RestaurantDetails,
  RoomTitle,
  SidewaysOverflow,
  HowTheTitleIsCut,
} from '../screenplay/questions';
import { readPrintedTime } from '../screenplay/receipts';
import {
  CloseTheMenu,
  isPhone,
  MoveToLastItem,
  OpenDetailsFromTheHeading,
  OpenTheMenu,
  UsePhone,
} from '../screenplay/tasks';

Given(
  '{word} has read a receipt with {int} items for {string} and {string}',
  ({ actorCalled }, assistant: string, count: number, first: string, second: string) => {
    actorCalled(assistant).remember('receipt', {
      title: 'A long dinner',
      total: count,
      cardTipEur: 0,
      cashTipEur: 0,
      bankUsd: 0,
      roster: [first, second],
      items: Array.from({ length: count }, (_, index) => ({
        id: `item-${index}`,
        name: `Dish ${index + 1}`,
        en: `Dish ${index + 1}`,
        eur: 1,
      })),
    });
  },
);

Given(
  'the receipt says it was a {string} on {string}',
  ({ actorCalled }, mealType: string, printed: string) => {
    // The receipt is the one the assistant in the scenario has read, who is always Claude.
    const claude = actorCalled('Claude');
    claude.remember('receipt', {
      ...claude.recall('receipt'),
      mealType,
      purchasedAt: readPrintedTime(printed),
    });
  },
);

Given(
  "the receipt gives the restaurant's address as {string}",
  ({ actorCalled }, address: string) => {
    const claude = actorCalled('Claude');
    claude.remember('receipt', { ...claude.recall('receipt'), address });
  },
);

Given(/^(\w+) uses a (.+)$/, async ({ actorCalled }, person: string, phone: string) => {
  if (!isPhone(phone)) {
    throw new Error(`No phone is called "${phone}". Use small phone or typical phone.`);
  }
  await actorCalled(person).attemptsTo(UsePhone(phone));
});

When(
  "{word} opens the restaurant's details from the top of the room",
  async ({ actorCalled }, person: string) => {
    await actorCalled(person).attemptsTo(OpenDetailsFromTheHeading);
  },
);

When('{word} moves down to the last item', async ({ actorCalled }, person: string) => {
  await actorCalled(person).attemptsTo(MoveToLastItem);
});

Then(
  /^(\w+) reads "([^"]*)"( in full)? as the room's title$/,
  async ({ actorCalled }, person: string, title: string, inFull: string | undefined) => {
    const actor = actorCalled(person);
    await expect(actor.answer(RoomTitle)).toHaveAccessibleName(title);
    if (inFull !== undefined) {
      expect(await actor.answer(HowTheTitleIsCut)).toStrictEqual({ wider: false, past: false });
    }
  },
);

Then(
  '{word} reads that it was on {string} at {string}',
  async ({ actorCalled }, person: string, day: string, time: string) => {
    await expect(actorCalled(person).answer(PaidAt)).toHaveText(`${day} · ${time}`);
  },
);

Then(
  '{word} sees the whole width of the room without moving it sideways',
  async ({ actorCalled }, person: string) => {
    expect(await actorCalled(person).answer(SidewaysOverflow)).toBeLessThanOrEqual(0);
  },
);

Then(
  '{word} reads that the restaurant is at {string}',
  async ({ actorCalled }, person: string, address: string) => {
    await expect(actorCalled(person).answer(RestaurantDetails)).toContainText(address);
  },
);

Then(
  /^(\w+) can still change who (?:she|he|they) (?:is|are), edit the receipt and share the room$/,
  async ({ actorCalled }, person: string) => {
    const actor = actorCalled(person);
    for (const control of actor.answer(ControlsInReach)) {
      await expect(control).toBeInViewport();
    }
    // Editing is in the ⋮ menu, so the menu must hold it here too; it's closed again after.
    await actor.attemptsTo(OpenTheMenu);
    await expect(actor.answer(MenuItem('Edit receipt'))).toBeInViewport();
    await actor.attemptsTo(CloseTheMenu);
  },
);

Then(
  '{word} can still see whether the room is connected and how many people are here',
  async ({ actorCalled }, person: string) => {
    const share = actorCalled(person).answer(ConnectionStatus);
    await expect(share).toBeInViewport();
    await expect(share).toHaveAccessibleName(/^Share\. .*Connected, (only you|\d+ people) here$/);
  },
);

Then(
  '{word} sees a code near the top of the room that the others at the table can scan to join',
  async ({ actorCalled }, person: string) => {
    const actor = actorCalled(person);
    // Alone: Share invites the table rather than showing anyone's face.
    const share = actor.answer(ConnectionStatus);
    await expect(share).toHaveAccessibleName('Share. Invite the table. Connected, only you here');
    await expect(share).toContainText('Invite');
    const card = actor.answer(InviteCard);
    await expect(card).toBeInViewport();
    await expect(card.getByRole('button', { name: /bigger code to scan/ })).toContainText(
      'Splitting with the table?',
    );
    await expect(actor.answer(InviteCode)).toBeInViewport();
    await expect(actor.answer(InviteCode).locator('path')).toHaveAttribute('d', /\S/);
  },
);
