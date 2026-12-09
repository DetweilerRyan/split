import * as Y from 'yjs';
import { type ItemId, itemIdSchema } from '../domain/receipt/roomSnapshot';
import { ReceiptStore } from './receiptStore';

/**
 * Item ids made in turn, `new-item-1`, `new-item-2` and so on, in place of the shell's clock and
 * randomness. The prefix keeps them apart from a seed's ids, such as `item-1`.
 */
export function itemIdsInTurn(): () => ItemId {
  let made = 0;
  return () => itemIdSchema.parse(`new-item-${++made}`);
}

/** A store over `doc`, whose new items get the ids `itemIdsInTurn` makes. */
export function storeOver(doc: Y.Doc = new Y.Doc()): ReceiptStore {
  return new ReceiptStore(doc, itemIdsInTurn());
}
