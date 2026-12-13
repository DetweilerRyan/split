import type { CallToolResult } from '@modelcontextprotocol/server';
import { z } from 'zod';
import { type RoomId, createRoomId } from '@/domain/room/roomId';
import { roomPath } from '@/domain/room/roomPath';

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

/** What the `create_receipt_room` tool gives back besides its text: the new room's link. */
export const receiptRoomOutputSchema = z.object({
  roomUrl: z.url().describe('The new room. Anyone with this link can open and edit it.'),
});

const TRY_AGAIN =
  "No link was made. Try again in a minute; if it keeps failing, tell the user SplitSmart can't create rooms right now.";

/**
 * Creates a room on `deps.provisioner` holding `seedUpdate`, the receipt's new document as one
 * update, named by a UUID `deps.randomUUID` makes, and the tool's answer: the room's link, under
 * `origin`, as text and as `structuredContent`. The answer is a tool error with no link when
 * `deps.provisioner.isNotSetUp` says the server isn't set up to reach the rooms' server, or when
 * that server can't be reached or refuses a call. A room that was created is deleted first, so
 * nothing half-made stays behind.
 */
export async function createReceiptRoom(
  deps: CreateReceiptRoomDeps,
  origin: string,
  seedUpdate: Readonly<Uint8Array>,
): Promise<CallToolResult> {
  const { provisioner } = deps;
  const roomId = createRoomId(deps.randomUUID);
  try {
    await provisioner.create(roomId);
  } catch (error) {
    if (provisioner.isNotSetUp(error)) return notSetUp(error);
    // A call that timed out may still have created the room, and deleting one that doesn't exist
    // succeeds, so delete it either way.
    return toolError(
      `The room could not be created: ${reason(error)}${await deleted(provisioner, roomId)} ${TRY_AGAIN}`,
    );
  }
  try {
    await provisioner.write(roomId, seedUpdate);
  } catch (error) {
    return toolError(
      `The receipt could not be written into a new room: ${reason(error)}${await deleted(provisioner, roomId)} ${TRY_AGAIN}`,
    );
  }
  const roomUrl = `${origin}${roomPath(roomId)}`;
  return {
    content: [{ type: 'text', text: `Receipt room link (anyone with it can open it): ${roomUrl}` }],
    structuredContent: { roomUrl },
  };
}

/** Deletes the half-made room, and what the error adds about it: nothing, or that it's left. */
async function deleted(provisioner: RoomHost, roomId: RoomId): Promise<string> {
  try {
    await provisioner.delete(roomId);
    return '';
  } catch (error) {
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
