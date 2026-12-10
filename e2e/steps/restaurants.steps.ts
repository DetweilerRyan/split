import { expect } from '@playwright/test';
import { Then, When } from '../screenplay/fixtures';
import { OpenRoomId, RestaurantDetails } from '../screenplay/questions';
import { OpenDetailsFromTheHeading } from '../screenplay/tasks';

When(
  '{word} opens the restaurant details from the top of the room',
  async ({ actorCalled }, person: string) => {
    await actorCalled(person).attemptsTo(OpenDetailsFromTheHeading);
  },
);

Then(
  '{word} reads that {string} is at {string}',
  async ({ actorCalled }, person: string, restaurant: string, address: string) => {
    await expect(actorCalled(person).answer(RestaurantDetails(restaurant))).toContainText(address);
  },
);

Then(
  "{word} reads the open room's id in the details of {string}",
  async ({ actorCalled }, person: string, restaurant: string) => {
    const actor = actorCalled(person);
    await expect(actor.answer(RestaurantDetails(restaurant))).toContainText(
      `room: ${actor.answer(OpenRoomId)}`,
    );
  },
);
