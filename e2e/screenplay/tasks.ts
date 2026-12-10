import { expect } from '@playwright/test';
import type { Actor, Task } from './actor';
import { liveblocksDevServerUrl } from '../liveblocksDevServer';
import { ConnectionStatus, ItemRow, ReceiptHeading, RoomLinkFrom } from './questions';

/** Calls the MCP server's create_receipt_room tool with the receipt the actor remembers. */
export async function CreateReceiptRoom(actor: Actor): Promise<void> {
  const mcp = await actor.useMcpServer();
  const result = await mcp.callTool({
    name: 'create_receipt_room',
    arguments: { ...actor.recall('receipt') },
  });
  actor.remember('toolResult', result);
}

/** Opens the link another actor's tool call returned, and waits for the room to load. */
export function OpenRoomLinkFrom(assistant: Actor): Task {
  return async (actor) => {
    const page = await actor.browseTheWeb();
    await page.goto(actor.answer(RoomLinkFrom(assistant)));
    await page.waitForURL(/\/r\/[^/]+$/);
  };
}

/** Opens the app's home page, with no link. */
export async function OpenTheAppWithoutALink(actor: Actor): Promise<void> {
  const page = await actor.browseTheWeb();
  await page.goto('/');
}

/** Opens a room link whose id isn't a room's, and waits to be sent to the home page instead. */
export async function OpenARoomLinkThatNamesNoRoom(actor: Actor): Promise<void> {
  const page = await actor.browseTheWeb();
  await page.goto('/r/not-a-room');
  await page.waitForURL((url) => url.pathname === '/');
}

/** A receipt as an old link carried it, in its hash. */
const oldReceipt = encodeURIComponent(
  JSON.stringify({
    title: "Luigi's",
    cardTipEur: 0,
    cashTipEur: 0,
    bankUsd: 0,
    roster: [],
    items: [{ id: 'item-0', name: 'Burger', en: 'Burger', eur: 12 }],
  }),
);

/**
 * Where each old link pointed, by its name in a scenario: links that carried the receipt itself,
 * from before the app's server made rooms.
 */
const oldLinks: Readonly<Record<string, string>> = {
  'receipt link': `/ingest#ingest=${oldReceipt}`,
  'receipt link to the home page': `/?ingest=${oldReceipt}`,
  'room link carrying its receipt': `/#room=split-k3x9&seed=${oldReceipt}`,
};

/** Opens the old link named `link`, which the app no longer opens a room from. */
export function OpenOldLink(link: string): Task {
  const address = oldLinks[link];
  if (address === undefined) {
    throw new Error(
      `No old link is called "${link}". Use ${Object.keys(oldLinks).join(', ')}, or add it to ` +
        'oldLinks in e2e/screenplay/tasks.ts.',
    );
  }
  return async (actor) => {
    const page = await actor.browseTheWeb();
    await page.goto(address);
  };
}

/** Opens the room another actor is in, as if they had shared its link, and waits to connect. */
export function JoinRoomOf(host: Actor): Task {
  return async (actor) => {
    const page = await actor.browseTheWeb();
    await page.goto(host.page.url());
    await expect(actor.answer(ConnectionStatus)).toHaveAccessibleName(
      'Share. Connected, 2 people here',
    );
    await expect(host.answer(ConnectionStatus)).toHaveAccessibleName(
      'Share. Connected, 2 people here',
    );
  };
}

/**
 * The code a room's server closes a phone's connection with when the room already holds as many
 * as it can: `MAX_NUMBER_OF_CONCURRENT_CONNECTIONS_PER_ROOM` in `@liveblocks/core` 3.25.1
 * (dist/index.js, line 1455), whose message is "Room is already full". Written out here, not
 * imported from the app, so a wrong code in the app fails this test.
 */
const ROOM_IS_FULL = 4005;

/**
 * Opens the room another actor is in, while it's full. The dev server lets any number of phones
 * in, so the room's server is replaced at the edge for this actor only: every connection to it is
 * closed as a full room closes one.
 */
export function JoinFullRoomOf(host: Actor): Task {
  return async (actor) => {
    const page = await actor.browseTheWeb();
    const roomServer = new URL(liveblocksDevServerUrl).host;
    await page.context().routeWebSocket(
      (url) => url.host === roomServer,
      (socket) => socket.close({ code: ROOM_IS_FULL, reason: 'Room is already full' }),
    );
    await page.goto(host.page.url());
  };
}

/** A window the room opens over itself, in the words of the people at the table. */
export type RoomWindow = 'share' | 'restaurant details' | "who's at the table";

export function isRoomWindow(name: string): name is RoomWindow {
  return name === 'share' || name === 'restaurant details' || name === "who's at the table";
}

/** Opens the ⋮ menu in the room's bar. */
export async function OpenTheMenu(actor: Actor): Promise<void> {
  await actor.page.getByRole('banner').getByRole('button', { name: 'More actions' }).click();
}

/** Closes the open ⋮ menu, as a keyboard user would. */
export async function CloseTheMenu(actor: Actor): Promise<void> {
  await actor.page.keyboard.press('Escape');
  await expect(actor.page.getByRole('menu')).toBeHidden();
}

/** Chooses `item` from the ⋮ menu in the room's bar. */
async function chooseFromMenu(actor: Actor, item: string): Promise<void> {
  await OpenTheMenu(actor);
  await actor.page.getByRole('menu').getByRole('menuitem', { name: item }).click();
}

/** Opens `window` the way `actor` reaches it from the room's bar, and the window's name. */
function opening(
  window: RoomWindow,
  actor: Actor,
): { readonly open: Task; readonly title: RegExp } {
  const bar = actor.page.getByRole('banner');
  switch (window) {
    case 'share':
      return {
        open: async () => bar.getByRole('button', { name: /^Share\./ }).click(),
        title: /^Share this room$/,
      };
    case 'restaurant details':
      return {
        open: (it) => chooseFromMenu(it, 'Restaurant details Address, phone and website'),
        title: /.+/,
      };
    case "who's at the table":
      // The bar names whoever the room knows you as, or asks who you are.
      return {
        open: async () =>
          bar.getByRole('button', { name: new RegExp(`^(${actor.name}|Who are you\\?)$`) }).click(),
        title: /^Who are you on this bill\?$/,
      };
    default: {
      const unhandled: never = window;
      return unhandled;
    }
  }
}

/** Opens one of the room's windows, and waits until it's showing. */
export function OpenWindow(window: RoomWindow): Task {
  return async (actor) => {
    const { open, title } = opening(window, actor);
    await open(actor);
    await expect(actor.page.getByRole('dialog', { name: title })).toBeVisible();
  };
}

/** Taps the actor's own name on an item, which claims it for them. */
export function Claim(item: string): Task {
  return async (actor) => {
    await actor
      .answer(ItemRow(item))
      .getByRole('button', { name: actor.name, exact: true })
      .click();
  };
}

/** Opens the receipt's restaurant details from the ⋮ menu in the room's bar. */
export async function OpenReceiptDetails(actor: Actor): Promise<void> {
  await chooseFromMenu(actor, 'Restaurant details Address, phone and website');
}

/** Opens the restaurant's details from the top of the room, under its title. */
export async function OpenDetailsFromTheHeading(actor: Actor): Promise<void> {
  await actor
    .answer(ReceiptHeading)
    .getByRole('button', { name: 'Phone, website and directions' })
    .click();
}

/** A phone by its size, in the words of the people at the table. */
export type Phone = 'small phone' | 'typical phone';

export function isPhone(name: string): name is Phone {
  return name === 'small phone' || name === 'typical phone';
}

/** Each phone's screen: an iPhone SE's first size, and an iPhone 14's. */
const screens: Readonly<Record<Phone, { readonly width: number; readonly height: number }>> = {
  'small phone': { width: 320, height: 568 },
  'typical phone': { width: 390, height: 844 },
};

/** Browses on `phone` from now on. */
export function UsePhone(phone: Phone): Task {
  return async (actor) => {
    const page = await actor.browseTheWeb();
    await page.setViewportSize(screens[phone]);
  };
}

/** Scrolls the room down to the receipt's last item. */
export async function MoveToLastItem(actor: Actor): Promise<void> {
  await actor.page
    .getByRole('region', { name: 'Receipt items' })
    .getByRole('article')
    .last()
    .scrollIntoViewIfNeeded();
}

/** Edits the receipt, and deletes the item called `item` from it. */
export function RemoveItem(item: string): Task {
  return async (actor) => {
    await chooseFromMenu(actor, 'Edit receipt');
    await actor.page.getByRole('button', { name: `Delete ${item}`, exact: true }).click();
  };
}
