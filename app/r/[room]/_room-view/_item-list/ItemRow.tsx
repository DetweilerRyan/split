import { Check } from 'lucide-react';
import { Fragment, type ReactNode } from 'react';

import type { Locale } from '@/domain/locale/locale';
import { formatMoney, fromMinor, type CurrencyCode } from '@/domain/money/currency';
import type { ItemShare } from '@/domain/receipt/math';
import type { ParticipantId } from '@/domain/receipt/participantId';
import type { ItemId, Participant, ReceiptItem } from '@/domain/receipt/roomSnapshot';
import { mergeClasses } from '@/utils/mergeClasses';

import { AmountText } from '../AmountText';
import { ShownName } from '../ShownName';
import { useViewerLocale } from '../viewerLocale';

type ItemRowProps = {
  readonly item: ReceiptItem;
  /** What each of the item's claimants is charged for it, as the receipt's math splits it. */
  readonly shares: readonly ItemShare[];
  readonly participants: readonly Participant[];
  readonly activeId: ParticipantId;
  readonly currency: CurrencyCode;
  readonly onClaim: (itemId: ItemId, participantId: ParticipantId) => void;
  readonly onClaimAll: (
    itemId: ItemId,
    participants: readonly Participant[],
    claimed: boolean,
  ) => void;
};

/** A receipt line: the item, its price, and who claims it. */
export function ItemRow({
  item,
  shares,
  participants,
  activeId,
  currency,
  onClaim,
  onClaimAll,
}: ItemRowProps) {
  const { locale } = useViewerLocale();
  const claimants = new Set(shares.map(({ participant }) => participant.id));
  const allClaimed = participants.length > 0 && claimants.size === participants.length;
  const claimedByMe = claimants.has(activeId);
  return (
    <article className="border-b border-slate-100 p-4 last:border-b-0">
      <div className="flex items-start justify-between gap-3">
        <button
          className="flex min-w-0 flex-1 items-start gap-3 text-left"
          aria-pressed={claimedByMe}
          onClick={() => onClaim(item.id, activeId)}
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
              <ShownName person={person} />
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
          <ShownName person={participant} /> {money(minor)}
        </span>
      </Fragment>
    ));
  }
  return <span className="text-xs text-slate-500">{label}</span>;
}
