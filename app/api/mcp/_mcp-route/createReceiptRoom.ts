import type { CallToolResult } from '@modelcontextprotocol/server';
import { z } from 'zod';

import { type RoomId, createRoomId } from '@/domain/room/roomId';
import { roomLink } from '@/domain/room/roomPath';
import { type ErrorRoute, requestErrorLine } from '@/utils/requestErrorLine';
import { linkHrefSchema } from '@/utils/schemas/linkHref';

/**
 * What the tool needs to make a room: create it, write the receipt in, and delete it if the write
 * fails. Each call rejects when the rooms' server refuses it. `isNotSetUp` tells which refusals
 * mean the server isn't set up to reach it.
 */
export type RoomHost = {
  /** Creates the room. Rejects if it already exists. */
  readonly create: (roomId: RoomId) => Promise<void>;
  /** Applies an update to the room's document. Rejects if the room doesn't exist. */
  readonly write: (roomId: RoomId, update: Readonly<Uint8Array>) => Promise<void>;
  /** Deletes the room and its document. */
  readonly delete: (roomId: RoomId) => Promise<void>;
  readonly isNotSetUp: (error: unknown) => boolean;
};

/** Where `createReceiptRoom` makes the room, and what names it. */
export type CreateReceiptRoomDeps = {
  readonly provisioner: RoomHost;
  /** Makes a version 4 UUID, which names the room. */
  readonly randomUUID: () => string;
};

/**
 * What the `create_receipt_room` tool tells the agent it does, and how to fill in a receipt and
 * pass on the link it gives back.
 */
export const receiptRoomToolDescription =
  "Create a live SplitSmart room holding an extracted restaurant receipt, and return its shareable link. Follow the field descriptions strictly: unroll multi-quantity lines into 1x items, enter discounts as items, give tax and service charges in tax and serviceCharge rather than as items, never negative (a refund or reversal is a negative item), so the items, tax and serviceCharge add up to the printed total, never add subtotal lines or VAT already in the prices as items, and apply defaults (0 tips and bankUsd, [] roster) instead of asking for optional metadata. Anyone with the link can open the room, claim items, change the currency it's shown in, and add a tip you gave as 0. Nobody can change its items, prices, tax, service charge, total, or a tip you gave above 0, so check them before you call. Give the user the link exactly as returned in structuredContent.roomUrl, copied character for character: never retype, shorten or rebuild it, since a link with one character changed doesn't open this room.";

/** What the `create_receipt_room` tool gives back besides its text: the new room's link. */
export const receiptRoomOutputSchema = z.object({
  roomUrl: linkHrefSchema.describe(
    'The new room. Anyone with this link can open it and claim items.',
  ),
});

const LINK_INTRO = 'Receipt room link (anyone with it can open it): ';

/** What the reply asks of the assistant, since a link it retypes may not open the room. */
const COPY_EXACTLY =
  "Give the user this link exactly as it is here and in structuredContent.roomUrl, copied character for character. Never retype, shorten or rebuild it: a link with one character changed doesn't open this room.";

const TRY_AGAIN =
  "No link was made. Try again in a minute; if it keeps failing, tell the user SplitSmart can't create rooms right now.";

/**
 * Creates a room on `deps.provisioner` holding `seedUpdate`, the receipt's new document as one
 * update, named by a UUID `deps.randomUUID` makes, and the tool's answer: the room's link, under
 * `origin`, as text and as `structuredContent`. The answer is a tool error with no link when
 * `deps.provisioner.isNotSetUp` says the server isn't set up to reach the rooms' server, or when
 * that server can't be reached or refuses a call. A room that was created is deleted first, so
 * nothing half-made stays behind. Each error it answers with is logged too, as one line, as the
 * server logs any other, for `route`, with the room's id: the answer may hold less than the error.
 */
export async function createReceiptRoom(
  deps: CreateReceiptRoomDeps,
  origin: string,
  seedUpdate: Readonly<Uint8Array>,
  route: ErrorRoute,
): Promise<CallToolResult> {
  const { provisioner } = deps;
  const roomId = createRoomId(deps.randomUUID);
  try {
    await provisioner.create(roomId);
  } catch (error) {
    console.error(requestErrorLine(error, route, { roomId }));
    if (provisioner.isNotSetUp(error)) return notSetUp(error);
    // A call that timed out may still have created the room, and deleting one that doesn't exist
    // succeeds, so delete it either way.
    return toolError(
      `The room could not be created: ${reason(error)}${await deleted(provisioner, roomId, route)} ${TRY_AGAIN}`,
    );
  }
  try {
    await provisioner.write(roomId, seedUpdate);
  } catch (error) {
    console.error(requestErrorLine(error, route, { roomId }));
    return toolError(
      `The receipt could not be written into a new room: ${reason(error)}${await deleted(provisioner, roomId, route)} ${TRY_AGAIN}`,
    );
  }
  const roomUrl = roomLink(origin, roomId);
  return {
    content: [{ type: 'text', text: `${LINK_INTRO}${roomUrl}\n${COPY_EXACTLY}` }],
    structuredContent: { roomUrl },
  };
}

/**
 * Deletes the half-made room, and what the error adds about it: nothing, or that it's left, which
 * it logs too.
 */
async function deleted(provisioner: RoomHost, roomId: RoomId, route: ErrorRoute): Promise<string> {
  try {
    await provisioner.delete(roomId);
    return '';
  } catch (error) {
    console.error(requestErrorLine(error, route, { roomId }));
    return ` The empty room "${roomId}" could not be deleted either: ${reason(error)}`;
  }
}

/** The error for a server set up wrong, such as a missing or refused secret key. */
function notSetUp(error: unknown): CallToolResult {
  return toolError(
    `SplitSmart's server isn't set up to create rooms: ${reason(error)} No link was made. Tell the user, and don't retry.`,
  );
}

/** What `error` says, as a sentence: ending in a full stop, unless it already ends a sentence. */
function reason(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error);
  return /[.!?]$/.test(text) ? text : `${text}.`;
}

function toolError(text: string): CallToolResult {
  return { isError: true, content: [{ type: 'text', text }] };
}
