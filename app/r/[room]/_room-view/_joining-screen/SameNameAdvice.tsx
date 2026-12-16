import type { Participant } from '@/domain/receipt/roomSnapshot';

import { ShownName } from '../ShownName';

type SameNameAdviceProps = {
  /** Who joining as someone else with the name makes them: the name, and the number shown. */
  readonly another: Pick<Participant, 'name' | 'number'>;
};

/**
 * What joining with a name already on the receipt does, when it's someone else's: they'll show
 * with a number, such as "Bob 2", and an initial would tell them apart better (#401), and the name
 * can be changed later, on their page under People (#404). It advises, and never refuses the name.
 */
export function SameNameAdvice({ another }: SameNameAdviceProps) {
  return (
    <div className="flex flex-col gap-1 text-[15px] leading-snug text-slate-700">
      <p>
        If you're someone else, you'll show as{' '}
        <strong className="font-bold break-words text-slate-900">
          <ShownName person={another} />
        </strong>
        .
      </p>
      <p>
        Adding an initial, like “{another.name} M.”, helps everyone tell you apart. You can rename
        yourself under People once you've joined.
      </p>
    </div>
  );
}
