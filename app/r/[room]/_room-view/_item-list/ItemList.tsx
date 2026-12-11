import { useId } from 'react';
import type {
  ItemFields,
  ItemId,
  Participant,
  ParticipantId,
  ReceiptItem,
} from '@/domain/receipt/roomSnapshot';
import { formatMoney, type CurrencyCode } from '@/domain/money/currency';
import { shareItems } from '@/domain/receipt/math';
import { ItemRow } from './ItemRow';
import { useViewerLocale } from '../viewerLocale';

type ItemListProps = {
  /** All of the receipt's items, in the receipt's order, which their shares turn on. */
  readonly items: readonly ReceiptItem[];
  readonly participants: readonly Participant[];
  readonly activeId: ParticipantId | null;
  readonly editing: boolean;
  readonly currency: CurrencyCode;
  /** The items' total, in major units of the currency, as the receipt rounds it. */
  readonly total: number;
  readonly filter: 'all' | 'unclaimed' | 'mine';
  readonly onClaim: (itemId: ItemId, participantId: ParticipantId) => void;
  readonly onClaimAll: (
    itemId: ItemId,
    participants: readonly Participant[],
    claimed: boolean,
  ) => void;
  /** Writes one of the item's fields, as a person edits it. */
  readonly onUpdate: <K extends keyof ItemFields>(
    itemId: ItemId,
    field: K,
    value: ItemFields[K],
  ) => void;
  readonly onDelete: (itemId: ItemId) => void;
};

export function ItemList(props: ItemListProps) {
  const headingId = useId();
  const { locale } = useViewerLocale();
  // Shared before filtering, as each item's leftover units turn on its place in the whole receipt.
  const visible = shareItems(props.items, props.participants, props.currency).filter(
    ({ shares }) => {
      if (props.filter === 'unclaimed') return shares.length === 0;
      if (props.filter === 'mine')
        return shares.some(({ participant }) => participant.id === props.activeId);
      return true;
    },
  );

  return (
    <section className="overflow-hidden card" aria-labelledby={headingId}>
      <div className="flex items-center justify-between border-b border-slate-100 px-4 py-4">
        <div>
          <h2 id={headingId} className="font-extrabold text-slate-900">
            Receipt items
          </h2>
          <p className="text-xs text-slate-500">{props.items.length} items · tap to claim</p>
        </div>
        <span className="rounded-lg bg-indigo-50 px-2.5 py-1 font-mono text-sm font-bold text-indigo-800">
          {formatMoney(props.total, props.currency, locale)}
        </span>
      </div>
      {visible.length > 0 ? (
        visible.map(({ item, shares }) => (
          <ItemRow
            key={item.id}
            item={item}
            shares={shares}
            participants={props.participants}
            activeId={props.activeId}
            editing={props.editing}
            currency={props.currency}
            onClaim={props.onClaim}
            onClaimAll={props.onClaimAll}
            onUpdate={props.onUpdate}
            onDelete={props.onDelete}
          />
        ))
      ) : (
        <p className="p-8 text-center text-sm text-slate-500">No items match this filter.</p>
      )}
    </section>
  );
}
