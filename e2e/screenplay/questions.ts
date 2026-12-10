import type { Locator } from '@playwright/test';
import { z } from 'zod';
import { type Scan, scanForBarriers } from './accessibility';
import type { Actor, Question } from './actor';
import { parseRoomPath } from '../../src/domain/room/roomPath';

/** What the create_receipt_room tool gives back besides its text, as the tool declares it. */
const roomOutput = z.object({ roomUrl: z.url() });

/** The text an MCP tool call returned to an actor. */
export function ToolResultText(assistant: Actor): Question<string> {
  return () => {
    const { content } = assistant.recall('toolResult');
    return content.map((part) => (part.type === 'text' ? part.text : '')).join('\n');
  };
}

/** Whether the server reported the actor's last tool call as failed. */
export function ToolCallFailed(assistant: Actor): Question<boolean> {
  return () => assistant.recall('toolResult').isError === true;
}

/** The room link in an actor's tool result, from its structured content. */
export function RoomLinkFrom(assistant: Actor): Question<string> {
  return () => {
    const output = roomOutput.safeParse(assistant.recall('toolResult').structuredContent);
    if (!output.success) {
      throw new Error(
        `${assistant.name}'s tool result holds no room link: ${JSON.stringify(assistant.recall('toolResult'))}`,
      );
    }
    return output.data.roomUrl;
  };
}

/** Share in the room's bar, whose name says how the room is connected and how many are here. */
export function ConnectionStatus({ page }: Actor): Locator {
  return page.getByRole('banner').getByRole('button', { name: /^Share\./ });
}

/** The controls the room's bar keeps in reach: who you are, the menu of actions, and Share. */
export function ControlsInReach(actor: Actor): readonly Locator[] {
  const bar = actor.page.getByRole('banner');
  return [
    // The bar names whoever the room knows you as, or asks who you are.
    bar.getByRole('button', { name: new RegExp(`^(${actor.name}|Who are you\\?)$`) }),
    bar.getByRole('button', { name: 'More actions', exact: true }),
    actor.answer(ConnectionStatus),
  ];
}

/** The top of the room: its title, when and where the meal was, and the restaurant's details. */
export function ReceiptHeading({ page }: Actor): Locator {
  return page.getByRole('region').filter({ has: page.getByRole('heading', { level: 1 }) });
}

/** The room's title, as its one top-level heading. */
export function RoomTitle({ page }: Actor): Locator {
  return page.getByRole('heading', { level: 1 });
}

/**
 * How the room's title is cut short, if it is: whether its text is wider than its box, and whether
 * its box runs past either edge of the screen. Each is `false` when the title shows in full. It
 * wraps rather than clipping lines, so its height isn't checked.
 */
export function HowTheTitleIsCut(
  actor: Actor,
): Promise<{ readonly wider: boolean; readonly past: boolean }> {
  return actor.answer(RoomTitle).evaluate((title) => {
    const box = title.getBoundingClientRect();
    return {
      wider: title.scrollWidth > title.clientWidth,
      past: box.left < 0 || box.right > window.innerWidth,
    };
  });
}

/** How far the room's page reaches past the screen's right edge, so it would move sideways. */
export function SidewaysOverflow({ page }: Actor): Promise<number> {
  return page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
}

/** The restaurant's details dialog, whatever the receipt is titled. */
export function RestaurantDetails({ page }: Actor): Locator {
  return page.getByRole('dialog').filter({
    has: page.getByRole('button', { name: 'Close restaurant details' }),
  });
}

/**
 * The room's code on the invite card. The card's button names it in words, so the drawing itself is
 * hidden from the accessibility tree, and found by its test id.
 */
export function InviteCode(actor: Actor): Locator {
  return actor.answer(InviteCard).getByTestId('invite-qr');
}

/** An item of the open ⋮ menu, by its name. */
export function MenuItem(item: string): Question<Locator> {
  return ({ page }) => page.getByRole('menu').getByRole('menuitem', { name: item, exact: true });
}

/** The card near the top of the room that invites the table in. */
export function InviteCard({ page }: Actor): Locator {
  return page.getByRole('region', { name: 'Invite the table', exact: true });
}

/** One line of the receipt, by the item's name. */
export function ItemRow(item: string): Question<Locator> {
  return ({ page }) =>
    page
      .getByRole('region', { name: 'Receipt items' })
      .getByRole('article')
      .filter({ has: page.getByText(item, { exact: true }) });
}

/** One person's card under "Per-person totals". */
export function TotalsFor(person: string): Question<Locator> {
  return ({ page }) =>
    page
      .getByRole('region', { name: 'Per-person totals' })
      .getByRole('article')
      .filter({ has: page.getByRole('heading', { name: person, exact: true }) });
}

/** The summary's notice that the receipt's items no longer add up to its printed total. */
export function TotalMismatchNotice({ page }: Actor): Locator {
  return page.getByRole('status').filter({ hasText: /^Items add up to / });
}

/** The receipt's title, as the room's top-level heading shows it. */
export function ReceiptTitle(title: string): Question<Locator> {
  return ({ page }) => page.getByRole('heading', { level: 1, name: title, exact: true });
}

/** The home page's steps for starting a room, one item each. */
export function StepsToStartARoom({ page }: Actor): Locator {
  return page
    .getByRole('main')
    .filter({ has: page.getByRole('heading', { name: 'Start a room', exact: true }) })
    .getByRole('listitem');
}

/** The home page's line about links from before rooms were made by an assistant. */
export function OlderLinksNotice({ page }: Actor): Locator {
  return page.getByRole('main').getByText(/^Older SplitSmart links no longer work/);
}

/** What a phone is told under the heading "This room is full", when the room it opens is full. */
export function RoomFullNotice({ page }: Actor): Locator {
  return page
    .getByRole('main')
    .filter({ has: page.getByRole('heading', { name: 'This room is full', exact: true }) })
    .getByRole('paragraph');
}

/** The page an old link opens, by its heading. */
export function OldLinkNotice({ page }: Actor): Locator {
  return page
    .getByRole('main')
    .filter({ has: page.getByRole('heading', { name: 'This link no longer works', exact: true }) });
}

/** When the receipt was paid, as the line under the room's title shows it. */
export function PaidAt(actor: Actor): Locator {
  return actor.answer(ReceiptHeading).getByRole('paragraph').first();
}

/** The restaurant details dialog for the receipt titled `title`. */
export function ReceiptDetails(title: string): Question<Locator> {
  return ({ page }) => page.getByRole('dialog', { name: title, exact: true });
}

/** The id of the room the actor has open, read from the page's address as the app reads it. */
export function OpenRoomId({ page }: Actor): string {
  const id = parseRoomPath(new URL(page.url()).pathname);
  if (id === null) throw new Error(`No room is open at ${page.url()}.`);
  return id;
}

/** The accessibility barriers an automated check finds in what the actor sees now. */
export function BarriersOnScreen({ page }: Actor): Promise<Scan> {
  return scanForBarriers(page);
}
