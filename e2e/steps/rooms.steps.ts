import { expect } from '@playwright/test';
import type { DataTable } from 'playwright-bdd';

import { Given, Then, When } from '../screenplay/fixtures';
import {
  ControlsOutOfReach,
  MenuItem,
  PaidAt,
  RoomFullNotice,
  RoomTitle,
  WhatRunsOffTheScreen,
} from '../screenplay/questions';
import {
  BeRefusedAReceiptRoom,
  CreateReceiptRoom,
  GiveIds,
  JoinAsThemselves,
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

Given(
  '{word} was refused a receipt room after giving the items these ids:',
  async ({ actorCalled }, assistant: string, table: DataTable) => {
    await actorCalled(assistant).attemptsTo(GiveIds(table.hashes()), BeRefusedAReceiptRoom);
  },
);

When(
  '{word} opens/opened the room link {word} was given',
  async ({ actorCalled }, person: string, assistant: string) => {
    await actorCalled(person).attemptsTo(OpenRoomLinkFrom(actorCalled(assistant)));
  },
);

When(
  '{word} joins/joined the receipt room {word} created',
  async ({ actorCalled }, person: string, assistant: string) => {
    await actorCalled(person).attemptsTo(
      OpenRoomLinkFrom(actorCalled(assistant)),
      JoinAsThemselves,
    );
  },
);

When(
  '{word} joins/joined the receipt room {word} created on a {phone}',
  async ({ actorCalled }, person: string, assistant: string, phone: Phone) => {
    await actorCalled(person).attemptsTo(
      UsePhone(phone),
      OpenRoomLinkFrom(actorCalled(assistant)),
      JoinAsThemselves,
    );
  },
);

Given(
  '{word} and {word} joined the receipt room {word} created',
  async ({ actorCalled }, host: string, guest: string, assistant: string) => {
    const claude = actorCalled(assistant);
    await claude.attemptsTo(CreateReceiptRoom);
    await actorCalled(host).attemptsTo(OpenRoomLinkFrom(claude), JoinAsThemselves);
    await actorCalled(guest).attemptsTo(JoinRoomOf(actorCalled(host)));
  },
);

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
  '{word} reads that the receipt was paid on {string}',
  async ({ actorCalled }, person: string, when: string) => {
    await expect(actorCalled(person).answer(PaidAt)).toHaveText(when);
  },
);

Then(
  '{word} sees the whole room, title included, without moving it sideways',
  async ({ actorCalled }, person: string) => {
    const actor = actorCalled(person);
    await expect.poll(() => actor.answer(WhatRunsOffTheScreen)).toStrictEqual([]);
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
  "{word} can reach {string} on opening the room's menu",
  async ({ actorCalled }, person: string, item: string) => {
    const actor = actorCalled(person);
    await actor.attemptsTo(OpenTheMenu);
    await expect(actor.answer(MenuItem(item))).toBeInViewport();
  },
);

When(
  '{word} opens the {window} window',
  async ({ actorCalled }, person: string, window: RoomWindow) => {
    await actorCalled(person).attemptsTo(OpenWindow(window));
  },
);
