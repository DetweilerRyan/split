import { Fragment, type ReactNode, useId } from 'react';
import { Check, Trash2 } from 'lucide-react';
import type {
  ItemFields,
  ItemId,
  Participant,
  ParticipantId,
  ReceiptItem,
} from '@/domain/receipt/roomSnapshot';
import { formatMoney, fromMinor, type CurrencyCode } from '@/domain/money/currency';
import type { ItemShare } from '@/domain/receipt/math';
import { amountFromField, zeroAmount } from '@/domain/money/amount';
import { mergeClasses } from '@/utils/mergeClasses';
import { AmountText, UnreadableAmount } from '../AmountText';
import { DecimalInput, commitTyped } from '../DecimalInput';
import { useViewerLocale } from '../viewerLocale';
import type { Locale } from '@/domain/locale/locale';

type ItemRowProps = {
  readonly item: ReceiptItem;
  /** What each of the item's claimants is charged for it, as the receipt's math splits it. */
  readonly shares: readonly ItemShare[];
  readonly participants: readonly Participant[];
  readonly activeId: ParticipantId | null;
  readonly editing: boolean;
  readonly currency: CurrencyCode;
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

type EditorProps = Pick<ItemRowProps, 'item' | 'currency' | 'onUpdate' | 'onDelete'>;

type ClaimerProps = Pick<
  ItemRowProps,
  'item' | 'shares' | 'participants' | 'activeId' | 'currency' | 'onClaim' | 'onClaimAll'
>;

/** A receipt line: its fields while the receipt is being edited, and its claims otherwise. */
export function ItemRow({
  item,
  shares,
  participants,
  activeId,
  editing,
  currency,
  onClaim,
  onClaimAll,
  onUpdate,
  onDelete,
}: ItemRowProps) {
  if (editing) {
    return <ItemEditor item={item} currency={currency} onUpdate={onUpdate} onDelete={onDelete} />;
  }
  return (
    <ItemClaimer
      item={item}
      shares={shares}
      participants={participants}
      activeId={activeId}
      currency={currency}
      onClaim={onClaim}
      onClaimAll={onClaimAll}
    />
  );
}

function ItemEditor({ item, currency, onUpdate, onDelete }: EditorProps) {
  const priceNoteId = useId();
  return (
    <div className="grid gap-2 p-4 sm:grid-cols-[1fr_1fr_7rem_auto]">
      <input
        aria-label="Item name"
        className="input"
        defaultValue={item.name}
        onBlur={(event) => onUpdate(item.id, 'name', event.target.value)}
      />
      <input
        aria-label="English name"
        className="input"
        defaultValue={item.en}
        onBlur={(event) => onUpdate(item.id, 'en', event.target.value)}
      />
      <div>
        <DecimalInput
          aria-label={`Price in ${currency}`}
          aria-describedby={item.eur.kind === 'invalid' ? priceNoteId : undefined}
          value={item.eur.kind === 'valid' ? item.eur.value : ''}
          currency={currency}
          onCommit={(text) => {
            const typed = amountFromField(text, currency);
            // A price that didn't decode shows blank; leaving it blank keeps the text stored.
            if (typed.kind === 'empty' && item.eur.kind === 'invalid') return 'accepted';
            return commitTyped(typed, 'amount', (amount) =>
              onUpdate(item.id, 'eur', amount ?? zeroAmount),
            );
          }}
        />
        <UnreadableAmount amount={item.eur} id={priceNoteId} />
      </div>
      <button
        aria-label={`Delete ${item.name}`}
        className="button-secondary justify-center text-rose-700"
        onClick={() => onDelete(item.id)}
      >
        <Trash2 size={15} />
      </button>
    </div>
  );
}

function ItemClaimer({
  item,
  shares,
  participants,
  activeId,
  currency,
  onClaim,
  onClaimAll,
}: ClaimerProps) {
  const { locale } = useViewerLocale();
  const claimants = new Set(shares.map(({ participant }) => participant.id));
  const allClaimed = participants.length > 0 && claimants.size === participants.length;
  const claimedByMe = activeId !== null && claimants.has(activeId);
  return (
    <article className="border-b border-slate-100 p-4 last:border-b-0">
      <div className="flex items-start justify-between gap-3">
        <button
          className="flex min-w-0 flex-1 items-start gap-3 text-left"
          aria-pressed={claimedByMe}
          // Until you choose who you are, tapping claims nothing. It stays focusable, so a screen
          // reader still finds the item.
          aria-disabled={activeId === null}
          onClick={() => {
            if (activeId !== null) onClaim(item.id, activeId);
          }}
        >
          <span
            className={`mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-md border ${claimedByMe ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-300 bg-white'}`}
          >
            {claimedByMe && <Check size={14} />}
          </span>
          <span className="min-w-0">
            <span className="block text-sm font-extrabold wrap-break-word text-slate-900">
              {item.name}
            </span>
            {item.en !== '' && (
              <span className="block text-xs text-slate-500 italic">{item.en}</span>
            )}
          </span>
        </button>
        <span
          className={mergeClasses(
            'font-mono text-sm font-bold',
            // Text that didn't decode can be any length, so it wraps rather than widening the row:
            // between words where it can, and inside a word only when the word can't fit.
            item.eur.kind === 'invalid'
              ? 'max-w-[45%] min-w-0 text-right wrap-anywhere'
              : 'shrink-0',
          )}
        >
          <AmountText
            amount={item.eur}
            format={(amount) => formatMoney(amount, currency, locale)}
          />
        </span>
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 pl-8">
        <div className="flex flex-wrap gap-1.5">
          {participants.map((person) => (
            <button
              key={person.id}
              className={`rounded-lg border px-2.5 py-1 text-xs font-semibold ${claimants.has(person.id) ? 'border-indigo-200 bg-indigo-50 text-indigo-800' : 'border-slate-200 text-slate-500'}`}
              aria-pressed={claimants.has(person.id)}
              onClick={() => onClaim(item.id, person.id)}
            >
              {person.name}
            </button>
          ))}
          <button
            className="rounded-lg border border-slate-200 bg-slate-100 px-2.5 py-1 text-xs font-bold"
            aria-pressed={allClaimed}
            onClick={() => onClaimAll(item.id, participants, !allClaimed)}
          >
            {/* The check only draws the pressed state, so it's left out of the button's name. */}
            {allClaimed && <span aria-hidden="true">✓ </span>}
            All
          </button>
        </div>
        <Sharing shares={shares} currency={currency} locale={locale} />
      </div>
    </article>
  );
}

/**
 * How the row says the item is shared: by no one, by one person alone, equally at one amount each,
 * or, when the amount doesn't divide evenly, each claimant's exact share in the participants' order.
 * Each claimant's name and amount stay on one line, and screen readers skip the dots between them.
 */
function Sharing({
  shares,
  currency,
  locale,
}: {
  readonly shares: readonly ItemShare[];
  readonly currency: CurrencyCode;
  readonly locale: Locale;
}) {
  const [first, second] = shares;
  function money(minor: number) {
    return formatMoney(fromMinor(minor, currency), currency, locale);
  }
  let label: ReactNode;
  if (first === undefined) label = 'Unclaimed';
  else if (second === undefined) label = 'Solo';
  else if (shares.every(({ minor }) => minor === first.minor)) label = `${money(first.minor)} each`;
  else {
    label = shares.map(({ participant, minor }, index) => (
      <Fragment key={participant.id}>
        {index > 0 && <span aria-hidden="true"> · </span>}
        <span className="whitespace-nowrap">
          {participant.name} {money(minor)}
        </span>
      </Fragment>
    ));
  }
  return <span className="text-xs text-slate-500">{label}</span>;
}
