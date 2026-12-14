import { type ReactNode, useId } from 'react';
import { type Participant, shownName } from '@/domain/receipt/roomSnapshot';
import { ShownName } from '../ShownName';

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

/**
 * The ring round a person's circle, for each `Here`: green now, and dimmed a moment ago. Dimmed as
 * the room's bar dims frozen faces, to 80%, of a green a shade darker, so the ring and dot keep 3:1
 * against the white round them, where green-600 at 80% would fall short.
 */
const ringFor = {
  now: 'ring-2 ring-green-600 ring-offset-2',
  aMomentAgo: 'ring-2 ring-green-700/80 ring-offset-2',
  no: '',
} as const;

/** The first letter of a name, as its circle shows it, such as "B" for "bob". */
export function initial(name: string) {
  return (Array.from(name.trim())[0] ?? '').toUpperCase();
}

/**
 * Whether someone is using a name on another phone: `now`; `aMomentAgo`, when this phone last knew,
 * while it reconnects; or `no`, as far as it knows, which is all it can say offline.
 */
export type Here = 'now' | 'aMomentAgo' | 'no';

/** What a screen reader hears after the name, for each `Here`. */
export const hereWords = { now: ', here now', aMomentAgo: ', here a moment ago', no: '' } as const;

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
        <ShownName person={person} on={sameName ? 'tint' : 'plain'} />
      </span>
      {sameName && (
        <span id={sameNameId} hidden>
          Same name
        </span>
      )}
    </button>
  );
}

/** How big a circle is, and its here-now dot: in a row of names, or on its own in a card. */
const circleSizes = {
  row: { circle: 'size-9 text-[15px]', dot: 'size-3.5 border-[2.5px]' },
  card: { circle: 'size-13 text-[21px]', dot: 'size-4 border-[3px]' },
} as const;

type PersonCircleProps = {
  readonly person: Participant;
  readonly here: Here;
  readonly size: keyof typeof circleSizes;
  /** Marks drawn on the circle's corners, such as "Same name"'s. */
  readonly children?: ReactNode;
};

/**
 * A person on the receipt as a circle, drawn only: their initial in their colour, ringed in green
 * with a dot when they're here now, or the same dimmed when they were a moment ago. Its caller says
 * so in words, as `hereWords` has them.
 */
export function PersonCircle({ person, here, size, children }: PersonCircleProps) {
  return (
    <span
      aria-hidden="true"
      className={`relative grid shrink-0 place-items-center rounded-full font-extrabold text-white ${circleSizes[size].circle} ${circleColours[person.colorIdx % circleColours.length]} ${ringFor[here]}`}
    >
      {/* The letter is generated content, which isn't text, so the visible text a name starts with
          is the person's name alone. */}
      <span data-initial={initial(person.name)} className="before:content-[attr(data-initial)]" />
      {here !== 'no' && (
        <span
          className={`absolute -right-0.5 -bottom-0.5 rounded-full border-white ${circleSizes[size].dot} ${here === 'now' ? 'bg-green-600' : 'bg-green-700/80'}`}
        />
      )}
      {children}
    </span>
  );
}
