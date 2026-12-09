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

/** The badge in the header that says how the room is connected and to how many people. */
export function ConnectionStatus({ page }: Actor): Locator {
  return page.getByRole('banner').getByRole('status');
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

/** The receipt's title, as the room shows it. */
export function ReceiptTitle(title: string): Question<Locator> {
  return ({ page }) => page.getByRole('heading', { name: title, exact: true });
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

/** The page an old link opens, by its heading. */
export function OldLinkNotice({ page }: Actor): Locator {
  return page
    .getByRole('main')
    .filter({ has: page.getByRole('heading', { name: 'This link no longer works', exact: true }) });
}

/** When the receipt was paid, as the room's bar shows it under the receipt's title. */
export function PaidAt({ page }: Actor): Locator {
  return page.getByRole('button', { name: /\(restaurant details\)$/ }).getByText(/\d{4}/);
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
