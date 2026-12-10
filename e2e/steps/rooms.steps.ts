import { expect } from '@playwright/test';
import { Given, Then, When } from '../screenplay/fixtures';
import {
  ConnectionStatus,
  ControlsOutOfReach,
  MenuItem,
  PaidAt,
  RefusalReason,
  RoomFullNotice,
  RoomTitle,
  WhatRunsOffTheScreen,
} from '../screenplay/questions';
import {
  CreateReceiptRoom,
  JoinFullRoomOf,
  JoinRoomOf,
  MoveToLastItem,
  OpenRoomLinkFrom,
  OpenTheMenu,
  OpenWindow,
  type Phone,
  type RoomWindow,
  UsePhone,
} from '../screenplay/tasks';

When('{word} creates/created a receipt room', async ({ actorCalled }, assistant: string) => {
  await actorCalled(assistant).attemptsTo(CreateReceiptRoom);
});

Then(
  '{word} is told the receipt is invalid because {string}',
  ({ actorCalled }, assistant: string, reason: string) => {
    expect(actorCalled(assistant).answer(RefusalReason)).toContain(reason);
  },
);

When(
  '{word} opens/opened the room link {word} was given',
  async ({ actorCalled }, person: string, assistant: string) => {
    await actorCalled(person).attemptsTo(OpenRoomLinkFrom(actorCalled(assistant)));
  },
);

When(
  '{word} opens/opened the room link {word} was given on a {phone}',
  async ({ actorCalled }, person: string, assistant: string, phone: Phone) => {
    await actorCalled(person).attemptsTo(UsePhone(phone), OpenRoomLinkFrom(actorCalled(assistant)));
  },
);

Given("{word} joined {word}'s room", async ({ actorCalled }, person: string, host: string) => {
  await actorCalled(person).attemptsTo(JoinRoomOf(actorCalled(host)));
});

When(
  "{word} tries to join {word}'s room while it's full",
  async ({ actorCalled }, person: string, host: string) => {
    await actorCalled(person).attemptsTo(JoinFullRoomOf(actorCalled(host)));
  },
);

Then(
  '{word} is told the room is full, and to try again when someone leaves',
  async ({ actorCalled }, person: string) => {
    await expect(actorCalled(person).answer(RoomFullNotice)).toHaveText(
      'Up to 10 phones can be in a room at once. Open the room link again when someone leaves.',
    );
  },
);

Then(
  "{word} reads {string} as the room's title",
  async ({ actorCalled }, person: string, title: string) => {
    await expect(actorCalled(person).answer(RoomTitle)).toHaveAccessibleName(title);
  },
);

Then(
  "{word} reads {string} as the room's title on opening the room link {word} was given",
  async ({ actorCalled }, person: string, title: string, assistant: string) => {
    const actor = actorCalled(person);
    await actor.attemptsTo(OpenRoomLinkFrom(actorCalled(assistant)));
    await expect(actor.answer(RoomTitle)).toHaveAccessibleName(title);
  },
);

Then(
  '{word} reads that the receipt was paid on {string}',
  async ({ actorCalled }, person: string, when: string) => {
    await expect(actorCalled(person).answer(PaidAt)).toHaveText(when);
  },
);

Then(
  '{word} sees the whole room, title included, without moving it sideways',
  async ({ actorCalled }, person: string) => {
    expect(await actorCalled(person).answer(WhatRunsOffTheScreen)).toStrictEqual([]);
  },
);

When('{word} moves/moved down to the last item', async ({ actorCalled }, person: string) => {
  await actorCalled(person).attemptsTo(MoveToLastItem);
});

Then(
  "{word} can still reach who's at the table, the room's menu and Share",
  async ({ actorCalled }, person: string) => {
    const actor = actorCalled(person);
    await expect.poll(() => actor.answer(ControlsOutOfReach)).toStrictEqual([]);
  },
);

Then(
  '{word} can still see whether the room is connected and how many people are here',
  async ({ actorCalled }, person: string) => {
    await expect(actorCalled(person).answer(ConnectionStatus)).toHaveAccessibleName(
      /^Share\. .*Connected, (only you|\d+ people) here$/,
    );
  },
);

When("{word} opens the room's menu", async ({ actorCalled }, person: string) => {
  await actorCalled(person).attemptsTo(OpenTheMenu);
});

Then(
  "{word} can reach {string} in the room's menu",
  async ({ actorCalled }, person: string, item: string) => {
    await expect(actorCalled(person).answer(MenuItem(item))).toBeInViewport();
  },
);

When(
  '{word} opens the {window} window',
  async ({ actorCalled }, person: string, window: RoomWindow) => {
    await actorCalled(person).attemptsTo(OpenWindow(window));
  },
);
