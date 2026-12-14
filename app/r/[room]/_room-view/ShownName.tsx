import type { Participant } from '@/domain/receipt/roomSnapshot';

/**
 * The slate a number is drawn in: slate-500, the owner's, where it keeps 4.5:1, on white and on
 * slate-50; a shade darker on an indigo-50 tint, where slate-500 falls to 4.26:1.
 */
const numberColours = { plain: 'text-slate-500', tint: 'text-slate-600' } as const;

type ShownNameProps = {
  readonly person: Pick<Participant, 'name' | 'number'>;
  /** What the name sits on: white or slate-50, or an indigo-50 tint, such as a chosen row's. */
  readonly on?: 'plain' | 'tint';
};

/**
 * A person's name as the room shows it: their name in the weight and colour around it, then, when
 * someone before them has the same name, their number at the same size, in regular weight and
 * slate, as in "Bob 2" (#401). The space and the number are text, so a control or heading holding
 * it is named "Bob 2", and its text reads "Bob 2" too.
 */
export function ShownName({ person, on = 'plain' }: ShownNameProps) {
  return (
    <>
      {person.name}
      {person.number !== null && (
        <>
          {' '}
          <span className={`font-normal ${numberColours[on]}`}>{person.number}</span>
        </>
      )}
    </>
  );
}
