import { useId } from 'react';

import { type Participant, shownName } from '@/domain/receipt/roomSnapshot';

import { type Here, PersonCircle, hereWords } from '../PersonCircle';
import { ShownName } from '../ShownName';

type NameRowProps = {
  readonly person: Participant;
  readonly here: Here;
  /**
   * Whether the name typed in the field is this one, which marks the row in place: a ring, a tint
   * and an "=" on the circle's corner, all drawn without changing the row's size.
   */
  readonly sameName: boolean;
  /** Joins as this person. */
  readonly onChoose: () => void;
};

/**
 * One name on the receipt, as a full-width button that joins as them: their circle, ringed in
 * green with a dot when they're here now, or the same dimmed when they were a moment ago, and their
 * name. A screen reader hears ", here now" or ", here a moment ago" after the name. When the field holds the same name, the row is ringed and tinted, and its circle gains an
 * "=" on the corner opposite the here-now dot. Nothing takes the name's room, so a long name never
 * re-wraps as the match comes and goes. A screen reader hears "Same name" as its description.
 */
export function NameRow({ person, here, sameName, onChoose }: NameRowProps) {
  const sameNameId = useId();
  return (
    <button
      type="button"
      // Named in one string, the name and then whether they're here now, so the circle's letter and
      // the "Same name" label stay out of it, and no space falls before the comma.
      aria-label={`${shownName(person)}${hereWords[here]}`}
      aria-describedby={sameName ? sameNameId : undefined}
      onClick={onChoose}
      className={`flex min-h-14 w-full items-center gap-3 rounded-2xl border border-slate-200 px-3.5 py-2 text-left transition-colors duration-150 motion-reduce:transition-none ${sameName ? 'bg-indigo-50 ring-2 ring-indigo-500 ring-inset' : 'bg-white hover:bg-slate-50'}`}
    >
      <PersonCircle person={person} here={here} size="row">
        {sameName && (
          // Two drawn bars rather than the "=" glyph, which sits off-centre in most fonts.
          <span className="absolute -top-1.5 -left-1.5 grid size-5 place-items-center rounded-full border-2 border-white bg-indigo-600">
            <svg viewBox="0 0 10 10" className="size-2.5" fill="none" stroke="currentColor">
              <path d="M2 3.5h6M2 6.5h6" strokeWidth="1.75" strokeLinecap="round" />
            </svg>
          </span>
        )}
      </PersonCircle>
      <span className="min-w-0 flex-1 text-base font-bold break-words text-slate-900">
        <ShownName person={person} />
      </span>
      {sameName && (
        <span id={sameNameId} hidden>
          Same name
        </span>
      )}
    </button>
  );
}
