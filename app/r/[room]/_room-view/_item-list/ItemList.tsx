import { useId } from 'react';
import type {
  ItemId,
  Participant,
  ParticipantId,
  ReceiptItem,
} from '@/domain/receipt/roomSnapshot';
import { formatMoney } from '@/domain/money/currency';
import { isClaimed } from '@/domain/receipt/math';
import { ItemRow } from './ItemRow';

type ItemListProps = {
  readonly items: readonly ReceiptItem[];
  readonly participants: readonly Participant[];
  readonly activeId: ParticipantId | null;
  readonly editing: boolean;
  readonly currency: string;
  /** The items' total, in major units of the currency, as the receipt rounds it. */
  readonly total: number;
  readonly filter: 'all' | 'unclaimed' | 'mine';
  readonly onClaim: (itemId: ItemId, participantId: ParticipantId) => void;
  readonly onClaimAll: (
    itemId: ItemId,
    participants: readonly Participant[],
    claimed: boolean,
  ) => void;
  readonly onUpdate: (itemId: ItemId, field: 'name' | 'en' | 'eur', value: string | number) => void;
  readonly onDelete: (itemId: ItemId) => void;
};

export function ItemList(props: ItemListProps) {
  const headingId = useId();
  const visible = props.items.filter((item) => {
    if (props.filter === 'unclaimed') return !isClaimed(item, props.participants);
    if (props.filter === 'mine')
      return props.activeId !== null && item.claims[props.activeId] === true;
    return true;
  });

  return (
    <section className="card overflow-hidden" aria-labelledby={headingId}>
      <div className="flex items-center justify-between border-b border-slate-100 px-4 py-4">
        <div>
          <h2 id={headingId} className="font-extrabold text-slate-900">
            Receipt items
          </h2>
          <p className="text-xs text-slate-500">{props.items.length} line items · tap to claim</p>
        </div>
        <span className="rounded-lg bg-indigo-50 px-2.5 py-1 font-mono text-sm font-bold text-indigo-800">
          {formatMoney(props.total, props.currency)}
        </span>
      </div>
      {visible.length > 0 ? (
        visible.map((item) => (
          <ItemRow
            key={item.id}
            item={item}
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
