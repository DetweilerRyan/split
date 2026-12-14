import { useId } from 'react';
import type { Participant } from '@/domain/receipt/roomSnapshot';

/**
 * The colour each person's circle is drawn in, by their colour index, so each keeps theirs. The
 * same hues the room's presence uses, a shade darker, so the white initial keeps 4.5:1.
 */
const circleColours = [
  'bg-indigo-700',
  'bg-emerald-700',
  'bg-amber-700',
  'bg-rose-700',
  'bg-violet-700',
  'bg-cyan-700',
  'bg-fuchsia-700',
] as const;

/** The first letter of a name, as its circle shows it, such as "B" for "bob". */
function initial(name: string) {
  return (Array.from(name.trim())[0] ?? '').toUpperCase();
}

type NameRowProps = {
  readonly person: Participant;
  /**
   * Whether someone is using this name on another phone right now, as far as this phone knows:
   * `false` while it's offline, when it can't tell.
   */
  readonly hereNow: boolean;
  /** Whether the name typed in the field is this one, which marks the row "Same name" in place. */
  readonly sameName: boolean;
  /** Joins as this person. */
  readonly onChoose: () => void;
  /** SKETCH, for the owner to choose between: how a "Same name" row is marked. Removed once chosen. */
  readonly sameNameMark: SameNameMark;
};

/** SKETCH: the ways of marking a "Same name" row the owner is choosing between. */
export type SameNameMark = 'pill' | 'line' | 'reserved' | 'badge';

/**
 * One name on the receipt, as a full-width button that joins as them: their circle, ringed in
 * green with a dot when they're here now, and their name. A screen reader hears ", here now" after
 * the name. When the field holds the same name, the row is ringed and labelled "Same name" in
 * place, without changing size, and the label is its description, not part of its name.
 */
export function NameRow({ person, hereNow: here, sameName, onChoose, sameNameMark }: NameRowProps) {
  const sameNameId = useId();
  return (
    <button
      type="button"
      // Named in one string, the name and then whether they're here now, so the circle's letter and
      // the "Same name" label stay out of it, and no space falls before the comma.
      aria-label={here ? `${person.name}, here now` : person.name}
      aria-describedby={sameName ? sameNameId : undefined}
      onClick={onChoose}
      className={`flex min-h-14 w-full items-center gap-3 rounded-2xl border border-slate-200 px-3.5 py-2 text-left transition-colors duration-150 motion-reduce:transition-none ${sameName ? 'bg-indigo-50 ring-2 ring-indigo-500 ring-inset' : 'bg-white hover:bg-slate-50'}`}
    >
      <span
        aria-hidden="true"
        className={`relative grid size-9 shrink-0 place-items-center rounded-full text-[15px] font-extrabold text-white ${circleColours[person.colorIdx % circleColours.length]} ${here ? 'ring-2 ring-green-600 ring-offset-2' : ''}`}
      >
        {/* The letter is generated content, which isn't text, so the visible text the row's name
            starts with is the person's name alone. */}
        <span data-initial={initial(person.name)} className="before:content-[attr(data-initial)]" />
        {here && (
          <span className="absolute -right-0.5 -bottom-0.5 size-3.5 rounded-full border-[2.5px] border-white bg-green-600" />
        )}
        {sameName && sameNameMark === 'badge' && (
          <span className="absolute -top-1.5 -left-1.5 grid size-5 place-items-center rounded-full border-2 border-white bg-indigo-600 text-[11px] leading-none font-extrabold text-white before:content-['=']" />
        )}
      </span>
      <span className="min-w-0 flex-1 text-base font-bold break-words text-slate-900">
        {person.name}
      </span>
      {(sameNameMark === 'pill' ? sameName : sameNameMark === 'reserved') && (
        // Shown as generated content, as the letter is. With 'reserved', every row keeps the pill's
        // room, and it's only seen on the row that matches.
        <span
          aria-hidden="true"
          className={`shrink-0 rounded-full bg-indigo-100 px-2.5 py-0.5 text-xs font-bold text-indigo-800 before:content-['Same_name'] ${sameName ? '' : 'invisible'}`}
        />
      )}
      {sameName && (
        <span id={sameNameId} hidden>
          Same name
        </span>
      )}
    </button>
  );
}
