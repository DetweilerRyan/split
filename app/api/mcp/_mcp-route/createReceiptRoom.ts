import type { CallToolResult } from '@modelcontextprotocol/server';
import { z } from 'zod';
import type { ReceiptSeed } from '@/domain/receipt/receiptSeed';
import { type RoomId, createRoomId } from '@/domain/room/roomId';
import { roomPath } from '@/domain/room/roomPath';
import { seedUpdate } from '@/sync/seedCodec';
import { ServerNotSetUpError, type RoomProvisioner } from '../../_liveblocks/liveblocks';

/** What the `create_receipt_room` tool gives back besides its text: the new room's link. */
export const receiptRoomOutputSchema = z.object({
  roomUrl: z.url().describe('The new room. Anyone with this link can open and edit it.'),
});

const TRY_AGAIN =
  "No link was made. Try again in a minute; if it keeps failing, tell the user SplitSmart can't create rooms right now.";

/**
 * Creates a Liveblocks room holding `seed`, named by a UUID `randomUUID` makes, and the tool's
 * answer: the room's link, under `origin`, as text and as `structuredContent`. The answer is a tool error with no link when the
 * server isn't set up to reach Liveblocks, or when Liveblocks can't be reached or refuses a call. A
 * room that was created is deleted first, so nothing half-made stays behind.
 */
export async function createReceiptRoom(
  provisioner: RoomProvisioner,
  randomUUID: () => string,
  origin: string,
  seed: ReceiptSeed,
): Promise<CallToolResult> {
  const roomId = createRoomId(randomUUID);
  try {
    await provisioner.create(roomId);
  } catch (error) {
    if (error instanceof ServerNotSetUpError) return notSetUp(error);
    // A call that timed out may still have created the room, and deleting one that doesn't exist
    // succeeds, so delete it either way.
    return toolError(
      `The room could not be created: ${reason(error)}.${await deleted(provisioner, roomId)} ${TRY_AGAIN}`,
    );
  }
  try {
    await provisioner.write(roomId, seedUpdate(seed));
  } catch (error) {
    return toolError(
      `The receipt could not be written into a new room: ${reason(error)}.${await deleted(provisioner, roomId)} ${TRY_AGAIN}`,
    );
  }
  const roomUrl = `${origin}${roomPath(roomId)}`;
  return {
    content: [{ type: 'text', text: `Receipt room link (anyone with it can open it): ${roomUrl}` }],
    structuredContent: { roomUrl },
  };
}

/** Deletes the half-made room, and what the error adds about it: nothing, or that it's left. */
async function deleted(provisioner: RoomProvisioner, roomId: RoomId): Promise<string> {
  try {
    await provisioner.delete(roomId);
    return '';
  } catch (error) {
    return ` The empty room ${roomId} could not be deleted either: ${reason(error)}.`;
  }
}

/** The error for a server set up wrong, such as a missing or refused secret key. */
function notSetUp(error: unknown): CallToolResult {
  return toolError(
    `SplitSmart's server isn't set up to create rooms: ${reason(error)} No link was made. Tell the user, and don't retry.`,
  );
}

function reason(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function toolError(text: string): CallToolResult {
  return { isError: true, content: [{ type: 'text', text }] };
}
