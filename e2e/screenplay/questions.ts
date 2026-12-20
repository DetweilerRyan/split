import type { Locator, Page } from '@playwright/test';
import { z } from 'zod';

import { type Scan, scanForBarriers } from './accessibility';
import type { Actor, Question } from './actor';
import { cell, type TableRow } from './tables';

/** What the create_receipt_room tool gives back besides its text, as the tool declares it. */
const roomOutput = z.object({ roomUrl: z.url() });

/**
 * Why the MCP server refused the receipt room the actor last asked for, as the text it returned.
 * When it made the room instead, a sentence saying so, which names no reason.
 */
export function RefusalReason(actor: Actor): string {
  const { content, isError } = actor.recall('toolResult');
  if (isError !== true)
    return `The MCP server made the room ${actor.name} asked for, refusing nothing.`;
  return content.map((part) => (part.type === 'text' ? part.text : '')).join('\n');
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

/** Share in the room's bar. */
export function ShareInTheBar({ page }: Actor): Locator {
  return page.getByRole('banner').getByRole('button', { name: 'Share', exact: true });
}

/** The room's bar saying you're `name`, in the button that opens who you are. */
export function YouInTheBar(name: string): Question<Locator> {
  return ({ page }) => page.getByRole('banner').getByRole('button', { name, exact: true });
}

/**
 * What joining with a name already on the receipt says the actor would be shown as, if they're
 * someone else, such as "If you're someone else, you'll show as Bob 2."
 */
export function ShownIfSomeoneElse({ page }: Actor): Locator {
  return page.getByText(/^If you're someone else, you'll show as /);
}

/** The joining screen, which asks who you are before you're in the room. */
export function JoiningScreen({ page }: Actor): Locator {
  return page
    .getByRole('main')
    .filter({ has: page.getByRole('heading', { level: 1, name: 'Who are you?' }) });
}

/** The names on the receipt the joining screen offers to choose from, in its order. */
export function NamesToChoose({ page }: Actor): Locator {
  return page
    .getByRole('region', { name: 'Or choose your name on the receipt' })
    .getByRole('button');
}

/** The name `person` on the joining screen, whether or not someone is using it now. */
export function NameToChoose(person: string): Question<Locator> {
  return ({ page }) =>
    page
      .getByRole('region', { name: 'Or choose your name on the receipt' })
      .getByRole('button', { name: new RegExp(`^${literally(person)}(, here now)?$`) });
}

/** The names in a table's order. Rows are a data table's, with a "person" column. */
export function NamesOf(rows: readonly TableRow[]): readonly string[] {
  return rows.map((row) => cell(row, 'person', 'people'));
}

/**
 * The question the joining screen asks when `name` is already on the receipt: the sheet's, for a
 * name typed, or the screen's heading, for the name this phone remembers. Each has its own wording.
 */
export function IsThatYouQuestion(name: string): Question<Locator> {
  return ({ page }) =>
    page
      .getByRole('dialog', {
        name: `There's already a ${name} on this receipt. Is that you?`,
        exact: true,
      })
      .or(
        page.getByRole('main').getByRole('heading', {
          level: 1,
          name: `${name} is already on this receipt. Is that you?`,
          exact: true,
        }),
      );
}

/** The name the actor's phone remembers, as they last joined, or `null` for none. */
export function NameTheirPhoneRemembers(actor: Actor): string | null {
  return actor.knows('rememberedName') ? actor.recall('rememberedName') : null;
}

/**
 * The joining screen's question about the name this phone remembers: whether to join with it, or,
 * when someone on the receipt has it, whether that's you.
 */
export function RememberedNameQuestion({ page }: Actor): Locator {
  return page.getByRole('main').getByRole('heading', {
    level: 1,
    name: /^Join as .+\?$| is already on this receipt\. Is that you\?$/,
  });
}

/** The faces Share shows, one for each other person here, or who were here. */
export function FacesOnShare(actor: Actor): Locator {
  return actor.answer(ShareInTheBar).getByTestId('share-circle');
}

/** What a screen reader hears of the room's status, such as how many people are here. */
export function RoomStatus({ page }: Actor): Locator {
  return page.getByRole('banner').getByRole('status');
}

/** Whether any part of `control` shows on the screen, as Playwright's `toBeInViewport` decides. */
function isOnScreen(control: Locator): Promise<boolean> {
  return control.evaluate(
    (element) =>
      new Promise<boolean>((resolve) => {
        const observer = new IntersectionObserver(([entry]) => {
          observer.disconnect();
          resolve((entry?.intersectionRatio ?? 0) > 0);
        });
        observer.observe(element);
      }),
  );
}

/**
 * Which of the controls the room's bar keeps in reach are missing or off the screen: who's at the
 * table, the room's menu, and Share. Empty when all of them show.
 */
export async function ControlsOutOfReach(actor: Actor): Promise<readonly string[]> {
  const bar = actor.page.getByRole('banner');
  const controls: readonly (readonly [string, Locator])[] = [
    ['who they are', actor.answer(YouInTheBar(actor.name))],
    ["the room's menu", bar.getByRole('button', { name: 'More actions', exact: true })],
    ['Share', actor.answer(ShareInTheBar)],
  ];
  const outOfReach: string[] = [];
  for (const [name, control] of controls) {
    // Only a control that's there is measured, so a missing one is reported, not waited for.
    if ((await control.count()) === 0) outOfReach.push(`${name} is missing`);
    else if (!(await isOnScreen(control))) outOfReach.push(`${name} is off the screen`);
  }
  return outOfReach;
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
 * What runs off the actor's screen, so they would have to move the room sideways or miss part of
 * its title: the title's text wider than its box, the title's box past either edge of the screen,
 * or the page wider than the screen. Empty when it all fits. The title wraps rather than clipping
 * lines, so its height isn't checked.
 */
export async function WhatRunsOffTheScreen(actor: Actor): Promise<readonly string[]> {
  const title = await actor.answer(RoomTitle).evaluate((heading) => {
    const box = heading.getBoundingClientRect();
    return {
      wider: heading.scrollWidth > heading.clientWidth,
      past: box.left < 0 || box.right > window.innerWidth,
    };
  });
  const overflow = await actor.page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  return [
    ...(title.wider ? ["the title's text is wider than its box"] : []),
    ...(title.past ? ["the title's box runs past the edge of the screen"] : []),
    ...(overflow > 0 ? [`the page is ${overflow}px wider than the screen`] : []),
  ];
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

/** Every line of the receipt, in order. */
export function ItemRows({ page }: Actor): Locator {
  return page.getByRole('region', { name: 'Receipt items' }).getByRole('article');
}

/** One line of the receipt, by the item's name. */
export function ItemRow(item: string): Question<Locator> {
  return (actor) =>
    actor.answer(ItemRows).filter({ has: actor.page.getByText(item, { exact: true }) });
}

/** `text` with each character a regular expression treats specially escaped. */
function literally(text: string): string {
  return text.replaceAll(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`);
}

/**
 * The receipt's lines as they read when no one has claimed anything: each row's item, then its
 * price, then "Unclaimed". Rows are a data table's, with "item" and "price" columns.
 */
export function UnclaimedLines(rows: readonly TableRow[]): readonly RegExp[] {
  return rows.map((row) => {
    const [item, price] = [cell(row, 'item', 'items'), cell(row, 'price', 'items')];
    return new RegExp(`${literally(item)}.*${literally(price)}.*Unclaimed`);
  });
}

/** How much of the receipt is claimed, described by what's still unclaimed. */
export function ClaimedProgress({ page }: Actor): Locator {
  return page.getByRole('progressbar', { name: 'Claimed', exact: true });
}

/** Every person's card under "Per-person totals", in the order the room lists them. */
export function EveryonesTotals({ page }: Actor): Locator {
  return page.getByRole('region', { name: 'Per-person totals' }).getByRole('article');
}

/**
 * What each person's card says, in a table's order: their name first, and what they owe last. Rows
 * are a data table's, with "person" and "owes" columns.
 */
export function OwedLines(rows: readonly TableRow[]): readonly RegExp[] {
  return rows.map((row) => {
    const [person, owes] = [cell(row, 'person', 'owes'), cell(row, 'owes', 'owes')];
    return new RegExp(`^${literally(person)}.*${literally(owes)}$`);
  });
}

/** One person's card under "Per-person totals". */
export function TotalsFor(person: string): Question<Locator> {
  return ({ page }) =>
    page
      .getByRole('region', { name: 'Per-person totals' })
      .getByRole('article')
      .filter({ has: page.getByRole('heading', { name: person, exact: true }) });
}

/** The card tip the receipt recorded, which the tip and exchange rate show with no field. */
export function FixedCardTip({ page }: Actor): Locator {
  return page
    .getByRole('region', { name: 'Tip and exchange rate' })
    .locator('dl')
    .filter({ hasText: /^Card tip/ });
}

/** The home page's steps for starting a room, one item each. */
export function StepsToStartARoom({ page }: Actor): Locator {
  return page
    .getByRole('main')
    .filter({ has: page.getByRole('heading', { name: 'Start a room', exact: true }) })
    .getByRole('listitem');
}

/** The status the app answered the link the actor checked last with. */
export function LinkStatus(actor: Actor): number {
  return actor.recall('linkStatus');
}

/** The actor's browser tab, for its title. */
export function BrowserTab({ page }: Actor): Page {
  return page;
}

/** What a room link that carries no room says, under the heading "This room link doesn't work". */
export function BrokenRoomLinkNotice({ page }: Actor): Locator {
  return page
    .getByRole('region', { name: "This room link doesn't work", exact: true })
    .getByRole('paragraph');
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

/** The restaurant details window for the receipt titled `title`, which it's named after. */
export function RestaurantDetails(title: string): Question<Locator> {
  return ({ page }) => page.getByRole('dialog', { name: title, exact: true });
}

/** The accessibility barriers an automated check finds in what the actor sees now. */
export function BarriersOnScreen({ page }: Actor): Promise<Scan> {
  return scanForBarriers(page);
}

/**
 * The names of the people on the receipt, in the order the actor's screen lists them: the names to
 * choose from before joining, or the people's cards in the room. The room a removed name leaves
 * while it closes holds no name.
 */
export function PeopleOnTheReceipt({ page }: Actor): Locator {
  return page
    .getByRole('region', { name: 'Or choose your name on the receipt' })
    .getByRole('button')
    .or(page.getByRole('region', { name: 'Per-person totals' }).getByRole('heading', { level: 3 }));
}

/** The names in a table's order. Rows are a data table's, with a "name" column. */
export function NamesInOrder(rows: readonly TableRow[]): readonly string[] {
  return rows.map((row) => cell(row, 'name', 'people in order'));
}

/**
 * The name field on a person's page or the page that adds someone. Its description is the line
 * under it, which says what the name typed would show as, when it's someone else's.
 */
export function NameField({ page }: Actor): Locator {
  return page.getByRole('textbox', { name: 'Name', exact: true });
}
