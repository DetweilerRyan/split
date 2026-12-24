import { expect, request } from '@playwright/test';

import { parseRoomPath } from '@/domain/room/roomPath';

import type { Actor, Notes, Task } from './actor';
import {
  ItemRow,
  JoiningScreen,
  NameField,
  NameToChoose,
  ReceiptHeading,
  NameTheirPhoneRemembers,
  RememberedNameQuestion,
  RoomLinkFrom,
  RoomStatus,
  ShareInTheBar,
  YouInTheBar,
} from './questions';
import { readPrintedTime } from './receipts';
import { cell, type TableRow } from './tables';

/** What an assistant read off a receipt: who is at the table, and each line's item and price. */
export type ReceiptAsRead = {
  readonly title: string;
  readonly people: readonly string[];
  readonly total: string;
  readonly items: readonly TableRow[];
};

/** Remembers `receipt` as the one the actor read, as they would send it to the MCP server. */
function RememberReceipt(receipt: Notes['receipt']): Task {
  return (actor) => {
    actor.remember('receipt', receipt);
    return Promise.resolve();
  };
}

/** Changes the receipt the actor remembers, as reading more of it would. */
function ChangeReceipt(change: (receipt: Notes['receipt']) => Notes['receipt']): Task {
  return (actor) => RememberReceipt(change(actor.recall('receipt')))(actor);
}

/** Reads a receipt: its title, who is at the table, its total, and each line's item and price. */
export function ReadReceipt({ title, people, total, items }: ReceiptAsRead): Task {
  return RememberReceipt({
    title,
    total: Number(total),
    cardTipEur: 0,
    cashTipEur: 0,
    bankUsd: 0,
    roster: [...people],
    items: items.map((row, index) => {
      const name = cell(row, 'item', 'receipt');
      return { id: `item-${index}`, name, en: name, eur: Number(cell(row, 'price', 'receipt')) };
    }),
  });
}

/** Reads a long receipt for `people`: `count` dishes at 1.00 each. */
export function ReadLongReceipt(count: number, people: readonly string[]): Task {
  return RememberReceipt({
    title: 'A long dinner',
    total: count,
    cardTipEur: 0,
    cashTipEur: 0,
    bankUsd: 0,
    roster: [...people],
    items: Array.from({ length: count }, (_, index) => ({
      id: `item-${index}`,
      name: `Dish ${index + 1}`,
      en: `Dish ${index + 1}`,
      eur: 1,
    })),
  });
}

/** The details an assistant reads off a receipt one at a time, in the words of a scenario. */
export const receiptDetails = [
  'total',
  'tax',
  'service charge',
  'card tip',
  'website',
  'address',
  'meal',
  'time',
] as const;
export type ReceiptDetail = (typeof receiptDetails)[number];

/** How each detail, as printed on the receipt, is written into the receipt the assistant sends. */
const writing: Readonly<Record<ReceiptDetail, (printed: string) => Partial<Notes['receipt']>>> = {
  total: (printed) => ({ total: Number(printed) }),
  tax: (printed) => ({ tax: Number(printed) }),
  'service charge': (printed) => ({ serviceCharge: Number(printed) }),
  'card tip': (printed) => ({ cardTipEur: Number(printed) }),
  website: (printed) => ({ website: printed }),
  address: (printed) => ({ address: printed }),
  meal: (printed) => ({ mealType: printed }),
  time: (printed) => ({ purchasedAt: readPrintedTime(printed) }),
};

/** Reads one more detail off the receipt, as printed on it. */
export function ReadDetail(detail: ReceiptDetail, printed: string): Task {
  return ChangeReceipt((receipt) => ({ ...receipt, ...writing[detail](printed) }));
}

/** A receipt as read, without its total, with the tax and service charge it adds on top. */
export type ReceiptWithChargesAsRead = Omit<ReceiptAsRead, 'total'> & {
  readonly tax: string;
  readonly serviceCharge: string;
};

/**
 * Reads a receipt that adds tax and a service charge on top of its items, whose total is what its
 * items, tax and service charge add up to.
 */
export function ReadReceiptAddingCharges({
  tax,
  serviceCharge,
  ...receipt
}: ReceiptWithChargesAsRead): Task {
  const total = [...receipt.items.map((row) => cell(row, 'price', 'receipt')), tax, serviceCharge]
    .reduce((sum, amount) => sum + Number(amount), 0)
    .toFixed(2);
  return (actor) =>
    actor.attemptsTo(
      ReadReceipt({ ...receipt, total }),
      ReadDetail('tax', tax),
      ReadDetail('service charge', serviceCharge),
    );
}

/** Finds no items on the receipt. */
export const FindNoItems: Task = ChangeReceipt((receipt) => ({ ...receipt, items: [] }));

/** Gives each item a table row names the id in that row. Rows have "item" and "id" columns. */
export function GiveIds(rows: readonly TableRow[]): Task {
  const ids = new Map(rows.map((row) => [cell(row, 'item', 'ids'), cell(row, 'id', 'ids')]));
  return ChangeReceipt((receipt) => {
    for (const name of ids.keys()) {
      if (!receipt.items.some((item) => item.name === name)) {
        throw new Error(`The receipt has no "${name}".`);
      }
    }
    return {
      ...receipt,
      items: receipt.items.map((item) => ({ ...item, id: ids.get(item.name) ?? item.id })),
    };
  });
}

/** Calls the MCP server's create_receipt_room tool with the receipt the actor remembers. */
export async function CreateReceiptRoom(actor: Actor): Promise<void> {
  const mcp = await actor.useMcpServer();
  const result = await mcp.callTool({
    name: 'create_receipt_room',
    arguments: { ...actor.recall('receipt') },
  });
  actor.remember('toolResult', result);
}

/** Asks the MCP server for a receipt room, as `CreateReceiptRoom` does, and fails unless it refuses. */
export async function BeRefusedAReceiptRoom(actor: Actor): Promise<void> {
  await CreateReceiptRoom(actor);
  if (actor.recall('toolResult').isError !== true) {
    throw new Error(`The MCP server made the room ${actor.name} asked for, refusing nothing.`);
  }
}

/**
 * Opens the link another actor's tool call returned, remembers the room's id, and waits until the
 * receipt has arrived: the joining screen asks who they are, or, on a phone that joined before, the
 * room shows.
 */
export function OpenRoomLinkFrom(assistant: Actor): Task {
  return async (actor) => {
    const page = await actor.browseTheWeb();
    await page.goto(actor.answer(RoomLinkFrom(assistant)));
    await page.waitForURL(/\/r\/[^/]+$/);
    const roomId = parseRoomPath(new URL(page.url()).pathname);
    if (roomId === null) throw new Error(`No room is open at ${page.url()}.`);
    actor.remember('roomId', roomId);
    await expect(
      actor
        .answer(JoiningScreen)
        .or(actor.answer(RememberedNameQuestion))
        .or(page.getByRole('banner')),
    ).toBeVisible();
  };
}

/** Waits until the room shows, with the actor in it as `name`. */
function BeInTheRoomAs(name: string): Task {
  return async (actor) => {
    await expect(actor.answer(YouInTheBar(name))).toBeVisible();
  };
}

/**
 * How long, at most, the others in a room take to hear about a phone once it hears them: both
 * presences go out as it connects. About 300 ms on Liveblocks' dev server on 2026-12-14, measured
 * from when the opening phone's joining screen showed to when Share's faces counted it, with
 * unjoined phones counted for the measurement. The wait now starts later, once that phone hears
 * the actor here now, so 1 s leaves more room than the measurement needs.
 */
const PRESENCE_ARRIVES_WITHIN_MS = 1000;

/**
 * Waits until each of `others` on the joining screen hears the actor here now, which shows their
 * phone has connected and its presence is live, then long enough for that phone's own presence to
 * reach the actor's. The second wait is a wait of its own, against the testing rule, because the
 * actor's screen has nothing to wait for: a phone that hasn't joined shows nowhere on it, by
 * design. A check that no one else shows needs this first, or it passes before the other phone
 * could have shown.
 */
export function WaitForTheOthersToBeHeard(others: readonly Actor[]): Task {
  return async (actor) => {
    for (const other of others) {
      await expect(other.answer(NameToChoose(actor.name))).toHaveAccessibleName(
        `${actor.name}, here now`,
      );
    }
    await actor.page.waitForTimeout(PRESENCE_ARRIVES_WITHIN_MS);
  };
}

/**
 * Chooses `name` from the names on the receipt the joining screen offers, and joins as them,
 * leaving "Remember my name on this phone" unticked, so the phone forgets any name it remembered.
 */
export function JoinAs(name: string): Task {
  return async (actor) => {
    await actor.answer(NameToChoose(name)).click();
    await BeInTheRoomAs(name)(actor);
    actor.remember('rememberedName', null);
  };
}

/** Chooses their own name on the joining screen, as someone on the receipt joining as themselves. */
export async function JoinAsThemselves(actor: Actor): Promise<void> {
  await JoinAs(actor.name)(actor);
}

/** Types `name` in the joining screen's field, and taps Join. */
function TypeNameAndJoin(name: string): Task {
  return async (actor) => {
    const { page } = actor;
    await page.getByRole('textbox', { name: 'Your name' }).fill(name);
    await page.getByRole('button', { name: 'Join', exact: true }).click();
  };
}

/** Joins with a name typed in the joining screen's field, rather than one chosen from the list. */
export function JoinWithNewName(name: string): Task {
  return async (actor) => {
    await TypeNameAndJoin(name)(actor);
    // The box is left unticked, so the app forgets any name the phone remembered.
    actor.remember('rememberedName', null);
  };
}

/** Waits until the room shows, whatever name the actor is shown by in it. */
async function BeInTheRoom(actor: Actor): Promise<void> {
  await expect(actor.page.getByRole('banner')).toBeVisible();
}

/**
 * Joins with `name`, which someone on the receipt already has, and, asked whether they're that
 * person, joins as another person with the name, shown with a number.
 */
export function JoinAsAnother(name: string): Task {
  return async (actor) => {
    await TypeNameAndJoin(name)(actor);
    await actor.page
      .getByRole('button', { name: `No, join as another ${name}`, exact: true })
      .click();
    await BeInTheRoom(actor);
    actor.remember('rememberedName', null);
  };
}

/** Whether a join leaves the phone remembering the name, as a scenario says it. */
export const rememberings = ['remembering it', 'without remembering it'] as const;
export type Remembering = (typeof rememberings)[number];

/** Ticks "Remember my name on this phone", or leaves it unticked, as `remembering` says. */
function ChooseRemembering(remembering: Remembering): Task {
  return async ({ page }) => {
    await page
      .getByRole('checkbox', { name: 'Remember my name on this phone' })
      .setChecked(remembering === 'remembering it');
  };
}

/** Reads a small receipt from Burger Barn with nobody on it, to make another room of. */
const ReadAnotherReceipt = ReadReceipt({
  title: 'Burger Barn',
  people: [],
  total: '9.00',
  items: [{ item: 'Big Mac', price: '9.00' }],
});

/**
 * Has `assistant` make another receipt room, then opens it and joins as `name`, a name nobody
 * there has, ticking "Remember my name on this phone" or not. A phone that remembers a name is
 * asked about it first, and chooses another.
 */
export function JoinAnotherRoomAs(assistant: Actor, name: string, remembering: Remembering): Task {
  return async (actor) => {
    await assistant.attemptsTo(ReadAnotherReceipt, CreateReceiptRoom);
    await OpenRoomLinkFrom(assistant)(actor);
    const { page } = actor;
    if (actor.answer(NameTheirPhoneRemembers) !== null) {
      await page.getByRole('button', { name: 'Use a different name', exact: true }).click();
    }
    await page.getByRole('textbox', { name: 'Your name' }).fill(name);
    await ChooseRemembering(remembering)(actor);
    await page.getByRole('button', { name: 'Join', exact: true }).click();
    await BeInTheRoomAs(name)(actor);
    actor.remember('rememberedName', remembering === 'remembering it' ? name : null);
  };
}

/**
 * Joins `assistant`'s room as `name`: chosen from the names on the receipt `assistant` read if
 * it's there, or typed if it isn't, leaving the box unticked. The actor's phone remembers no name.
 */
export function JoinWithName(assistant: Actor, name: string): Task {
  return async (actor) => {
    if (assistant.recall('receipt').roster.includes(name)) {
      await JoinAs(name)(actor);
      return;
    }
    await TypeNameAndJoin(name)(actor);
    await BeInTheRoomAs(name)(actor);
    actor.remember('rememberedName', null);
  };
}

/** Says yes when asked whether to join with `name`, the name this phone remembers. */
export function AgreeToJoinAs(name: string): Task {
  return async (actor) => {
    await actor.page.getByRole('button', { name: `Yes, join as ${name}`, exact: true }).click();
    await BeInTheRoomAs(name)(actor);
    actor.remember('rememberedName', name);
  };
}

/** Says they're the `name` on the receipt, when asked about the name this phone remembers. */
export function SayTheyAreThe(name: string): Task {
  return async (actor) => {
    await actor.page.getByRole('button', { name: `Yes, I'm that ${name}`, exact: true }).click();
    await BeInTheRoomAs(name)(actor);
    actor.remember('rememberedName', name);
  };
}

/** Asked about `remembered`, chooses another name, and joins with `name`, typed, forgetting it. */
export function JoinWithNewNameInstead(name: string, remembered: string): Task {
  return async (actor) => {
    const { page } = actor;
    await expect(actor.answer(RememberedNameQuestion)).toHaveAccessibleName(
      `Join as ${remembered}?`,
    );
    await page.getByRole('button', { name: 'Use a different name', exact: true }).click();
    await TypeNameAndJoin(name)(actor);
    await BeInTheRoomAs(name)(actor);
    actor.remember('rememberedName', null);
  };
}

/** Waits until the actor's room shows `others` here with them, so what each added has arrived. */
export function SeeEveryoneHere(others: readonly Actor[]): Task {
  return async (actor) => {
    await expect(actor.answer(RoomStatus)).toHaveText(
      others.length === 0 ? 'Only you here' : `${others.length + 1} people here`,
    );
  };
}

/** The name an actor goes by when `person` opens the room on another phone of theirs. */
export function otherPhoneOf(person: string): string {
  return `${person}, on another phone`;
}

/** Opens the app's home page, with no link. */
export async function OpenTheAppWithoutALink(actor: Actor): Promise<void> {
  const page = await actor.browseTheWeb();
  await page.goto('/');
}

/** How a room link can be broken on its way to someone, by their names in a scenario. */
export const linkChanges = ['with one character changed', 'cut short'] as const;
export type LinkChange = (typeof linkChanges)[number];

/** The room link `link` broken as `change` says: its first character swapped for another, or its last left off. */
function broken(link: string, change: LinkChange): string {
  const url = new URL(link);
  const segment = url.pathname.replace(/^\/r\//, '');
  const changed =
    change === 'cut short'
      ? segment.slice(0, -1)
      : `${segment.startsWith('A') ? 'B' : 'A'}${segment.slice(1)}`;
  return `${url.origin}/r/${changed}`;
}

/**
 * Asks the app for the room link the actor's own tool call returned, broken as `change` says when
 * it's given, as a plain request rather than in a browser, and remembers the status it answered
 * with.
 */
export function CheckRoomLink(change: LinkChange | null): Task {
  return async (actor) => {
    const link = actor.answer(RoomLinkFrom(actor));
    const client = await request.newContext();
    try {
      const response = await client.get(change === null ? link : broken(link, change), {
        maxRedirects: 0,
      });
      actor.remember('linkStatus', response.status());
    } finally {
      await client.dispose();
    }
  };
}

/** Opens the link another actor's tool call returned, broken as `change` says. */
export function OpenBrokenRoomLinkFrom(assistant: Actor, change: LinkChange): Task {
  return async (actor) => {
    const page = await actor.browseTheWeb();
    await page.goto(broken(actor.answer(RoomLinkFrom(assistant)), change));
  };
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
 * The old links, by their names in a scenario: links that carried the receipt itself, from before
 * the app's server made rooms.
 */
export const oldLinks = ['receipt link'] as const;
export type OldLink = (typeof oldLinks)[number];

/** Where each old link pointed. */
const oldAddresses: Readonly<Record<OldLink, string>> = {
  'receipt link': `/ingest#ingest=${oldReceipt}`,
};

/** Opens the old link named `link`, which the app no longer opens a room from. */
export function OpenOldLink(link: OldLink): Task {
  return async (actor) => {
    const page = await actor.browseTheWeb();
    await page.goto(oldAddresses[link]);
  };
}

/** Opens the room another actor is in, as if they had shared its link, and waits to connect. */
export function JoinRoomOf(host: Actor): Task {
  return async (actor) => {
    const page = await actor.browseTheWeb();
    await page.goto(host.page.url());
    await JoinAsThemselves(actor);
    await expect(actor.answer(RoomStatus)).toHaveText('2 people here');
    await expect(host.answer(RoomStatus)).toHaveText('2 people here');
  };
}

/**
 * The most phones a room lists at once, and the most one browser may have on a room's list.
 * Written out here, not imported from the app, so a wrong limit in the app fails this test.
 */
const MOST_PHONES_IN_A_ROOM = 200;
const MOST_PHONES_FOR_ONE_BROWSER = 8;

/** Asks the app for a room pass as a browser of its own would: with no cookie, so it's a new one. */
async function passFor(baseURL: string, roomId: string): Promise<string> {
  const answer = await fetch(new URL('/api/room-pass', baseURL), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      room: roomId,
      userId: `urn:split:user:session:${crypto.randomUUID()}`,
    }),
  });
  const { token } = (await answer.json()) as { readonly token: string };
  return token;
}

/** Puts a phone on the room's list, as the app's own does. Gives whether the server took it. */
async function sayHere(roomServerUrl: string, pass: string, roomId: string): Promise<boolean> {
  const answer = await fetch(new URL('/api/mutation', roomServerUrl), {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${pass}` },
    body: JSON.stringify({
      path: 'here:say',
      args: { roomId, phone: crypto.randomUUID(), person: null },
      format: 'json',
    }),
  });
  const { status } = (await answer.json()) as { readonly status: string };
  return status === 'success';
}

/**
 * Opens the room another actor is in, while it's full. The room is filled for real first: phones
 * are put on its list, a browser's worth at a time, until the server takes no more. They stay
 * listed for 25 seconds after, which the step that follows has to read the notice in.
 */
export function JoinFullRoomOf(host: Actor): Task {
  return async (actor) => {
    const page = await actor.browseTheWeb();
    const link = new URL(host.page.url());
    const roomId = parseRoomPath(link.pathname);
    if (roomId === null) throw new Error(`"${link.href}" isn't a room's link.`);
    const browsers = Math.ceil(MOST_PHONES_IN_A_ROOM / MOST_PHONES_FOR_ONE_BROWSER);
    let refused = 0;
    for (let browser = 0; browser < browsers; browser += 1) {
      const pass = await passFor(link.origin, roomId);
      for (let phone = 0; phone < MOST_PHONES_FOR_ONE_BROWSER; phone += 1) {
        if (!(await sayHere(actor.roomServerUrl, pass, roomId))) refused += 1;
      }
    }
    // The host's own phone is on the list, so the last of these found it full.
    expect(refused).toBeGreaterThan(0);
    await page.goto(host.page.url());
  };
}

/** The windows the room opens over itself, in the words of the people at the table. */
export const roomWindows = ['share', 'restaurant details', 'who you are'] as const;
export type RoomWindow = (typeof roomWindows)[number];

/** Opens the ⋮ menu in the room's bar. */
export async function OpenTheMenu(actor: Actor): Promise<void> {
  await actor.page.getByRole('banner').getByRole('button', { name: 'More actions' }).click();
}

/** Chooses `item`, by its name or the start of it, from the ⋮ menu in the room's bar. */
async function chooseFromMenu(actor: Actor, item: string | Readonly<RegExp>): Promise<void> {
  await OpenTheMenu(actor);
  await actor.page.getByRole('menu').getByRole('menuitem', { name: item }).click();
}

/** Opens `window` the way `actor` reaches it from the room's bar, and the window's name. */
function opening(
  window: RoomWindow,
  actor: Actor,
): { readonly open: Task; readonly title: RegExp } {
  switch (window) {
    case 'share':
      return {
        open: async () => actor.answer(ShareInTheBar).click(),
        title: /^Share this room$/,
      };
    case 'restaurant details':
      return {
        open: (it) => chooseFromMenu(it, 'Restaurant details Address, phone and website'),
        title: /.+/,
      };
    case 'who you are':
      // From the menu, whose item is named the same whatever name the actor is shown by.
      return {
        open: (it) => chooseFromMenu(it, /^Change who you are/),
        title: /^Who are you on this bill\?$/,
      };
    default: {
      const unhandled: never = window;
      return unhandled;
    }
  }
}

/**
 * Opens one of the room's windows, and waits until it's showing: it rises from the bottom of the
 * screen, so it's showing once its heading is all on screen.
 */
export function OpenWindow(window: RoomWindow): Task {
  return async (actor) => {
    const { open, title } = opening(window, actor);
    await open(actor);
    const shown = actor.page.getByRole('dialog', { name: title });
    await expect(shown.getByRole('heading', { name: title })).toBeInViewport({ ratio: 1 });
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

/** Opens the restaurant's details from the top of the room, under its title. */
export async function OpenDetailsFromTheHeading(actor: Actor): Promise<void> {
  await actor
    .answer(ReceiptHeading)
    .getByRole('button', { name: 'Phone, website and directions' })
    .click();
}

/** The phones, by their sizes, in the words of the people at the table. */
export const phones = ['small phone', 'typical phone'] as const;
export type Phone = (typeof phones)[number];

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

/** Opens the tips and the exchange rate from the ⋮ menu in the room's bar. */
export async function OpenTipAndRate(actor: Actor): Promise<void> {
  await chooseFromMenu(actor, 'Tip and exchange rate');
}

/** Adds a card tip of `amount`, which the receipt didn't record. */
export function AddCardTip(amount: string): Task {
  return async (actor) => {
    await OpenTipAndRate(actor);
    const field = actor.page.getByRole('textbox', { name: /^Card tip/ });
    await field.fill(amount);
    await field.blur();
  };
}

/**
 * Joins with `name`, typed in the joining screen the actor already has open, and waits until
 * they're in the room. It needs no connection: the phone joins its own copy of the receipt.
 */
export function JoinHereWithNewName(name: string): Task {
  return async (actor) => {
    await JoinWithNewName(name)(actor);
    await BeInTheRoomAs(name)(actor);
  };
}

/** Opens `assistant`'s room, joins with a new name, `name`, and waits until they're in the room. */
export function JoinRoomWithNewName(assistant: Actor, name: string): Task {
  return async (actor) => {
    await OpenRoomLinkFrom(assistant)(actor);
    await JoinHereWithNewName(name)(actor);
  };
}

/** The actor's phone loses its connection: the browser goes offline. */
export async function LoseTheConnection(actor: Actor): Promise<void> {
  await actor.page.context().setOffline(true);
}

/** The actor's phone gets its connection back: the browser goes online again. */
export async function GetTheConnectionBack(actor: Actor): Promise<void> {
  await actor.page.context().setOffline(false);
}

/**
 * Waits until the actor's phone has heard they were removed from the receipt, which takes them back
 * to the joining screen.
 */
export async function HearTheyWereRemoved(actor: Actor): Promise<void> {
  await expect(actor.answer(JoiningScreen)).toBeVisible();
}

/** Waits until the room's page called `title` shows, by the heading in its bar. */
function SeeThePage(title: string | Readonly<RegExp>): Task {
  return async (actor) => {
    await expect(actor.page.getByRole('heading', { level: 1, name: title })).toBeVisible();
  };
}

/** Opens the People page from who had the meal, under the room's heading. */
export async function OpenThePeoplePage(actor: Actor): Promise<void> {
  await actor.page.getByRole('link', { name: 'People on this bill', exact: true }).click();
  await SeeThePage('People on this bill')(actor);
}

/**
 * `name` as a pattern that matches it whole, whatever characters it holds, and followed by "You, on
 * this phone" where it's the actor's own.
 */
function whole(name: string): RegExp {
  const escaped = name.replaceAll(/[.*+?^$|()[\]{}\\]/g, String.raw`\$&`);
  return new RegExp(`^${escaped}(?: You, on this phone)?$`);
}

/** Opens the page of `name`, from their row on the People page. */
export function OpenPersonPage(name: string): Task {
  return async (actor) => {
    await OpenThePeoplePage(actor);
    await actor.page.getByRole('link', { name: whole(name) }).click();
    await SeeThePage(whole(name))(actor);
  };
}

/** Opens the page that adds someone, from the People page. */
export async function OpenTheAddPage(actor: Actor): Promise<void> {
  await OpenThePeoplePage(actor);
  await actor.page.getByRole('link', { name: 'Add someone', exact: true }).click();
  await SeeThePage('Add someone')(actor);
}

/** The pages of the room beside the room itself, in the words of the people at the table. */
export const roomPagePattern = /the People page|the page that adds someone|[A-Z][\w.]*'s page/;

/** Opens one of the room's pages, named as `roomPagePattern` names it, and waits until it shows. */
export function OpenRoomPage(page: string): Task {
  if (page === 'the People page') return OpenThePeoplePage;
  if (page === 'the page that adds someone') return OpenTheAddPage;
  return OpenPersonPage(page.replace(/'s page$/, ''));
}

/** Leaves the People page by Back, and waits until the room shows. */
async function BackToTheRoom(actor: Actor): Promise<void> {
  await actor.page.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(actor.page.getByRole('banner')).toBeVisible();
}

/** Opens the page of `name`, and types `newName` over their name, without saving it. */
export function StartRenaming(name: string, newName: string): Task {
  return async (actor) => {
    await OpenPersonPage(name)(actor);
    await actor.answer(NameField).fill(newName);
  };
}

/**
 * Renames `name` to `newName` on their page, saves it, and goes back to the room, through the
 * People page Save returns to.
 */
export function Rename(name: string, newName: string): Task {
  return async (actor) => {
    await StartRenaming(name, newName)(actor);
    await actor.page.getByRole('button', { name: 'Save', exact: true }).click();
    await SeeThePage('People on this bill')(actor);
    await BackToTheRoom(actor);
  };
}

/** Adds someone named `name` on the page that adds someone, and goes back to the room. */
export function AddSomeone(name: string): Task {
  return async (actor) => {
    await OpenTheAddPage(actor);
    await actor.answer(NameField).fill(name);
    await actor.page.getByRole('button', { name: 'Add', exact: true }).click();
    await SeeThePage('People on this bill')(actor);
    await BackToTheRoom(actor);
  };
}

/**
 * Removes `name` from the people on the receipt, from their page, and goes back to the room, or,
 * having removed themselves, waits for the joining screen.
 */
export function RemoveFromTheReceipt(name: string): Task {
  return async (actor) => {
    await OpenPersonPage(name)(actor);
    await actor.page.getByRole('button', { name: 'Remove from the bill', exact: true }).click();
    await actor.page.getByRole('button', { name: 'Remove', exact: true }).click();
    const people = actor.page.getByRole('heading', { level: 1, name: 'People on this bill' });
    await expect(people.or(actor.answer(JoiningScreen))).toBeVisible();
    if (await people.isVisible()) await BackToTheRoom(actor);
  };
}
