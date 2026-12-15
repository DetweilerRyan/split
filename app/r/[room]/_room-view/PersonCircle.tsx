import type { ReactNode } from 'react';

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

/** How big a circle is, and its here-now dot: in a row of names, or on its own in a card or page. */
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
