import * as Y from 'yjs';
import type { ReceiptSeed } from '../domain/receipt/receiptSeed';
import type { ParticipantId } from '../domain/receipt/roomSnapshot';
import { seedRoom } from '../domain/room/roomDocument';

/**
 * A new room's document holding `seed`, as `seedRoom` lays it out, as one Yjs update, for the
 * server to write into the room it creates. Each roster name's person gets an id `newPersonId`
 * makes. The seed is already decoded, so nothing here checks it again.
 */
export function seedUpdate(seed: ReceiptSeed, newPersonId: () => ParticipantId): Uint8Array {
  const doc = new Y.Doc();
  seedRoom(doc, seed, newPersonId);
  return Y.encodeStateAsUpdate(doc);
}
