import type { Participant } from '@/domain/receipt/roomSnapshot';

type ShownNameProps = {
  readonly person: Pick<Participant, 'name' | 'number'>;
  /**
   * Whether a name too long for its flex container cuts off with "…", keeping the number whole
   * beside it. The container must be a flex row.
   */
  readonly truncate?: boolean;
};

/** How the number looks: the name's size, in regular weight and slate-600. */
const NUMBER_STYLE = 'font-normal text-slate-600';

/**
 * A person's name as the room shows it: their name in the weight and colour around it, then, when
 * someone before them has the same name, their number at the same size, in regular weight and
 * slate-600, as in "Bob 2" (#401). Slate-600 keeps 6.77:1 even on an indigo-50 tint, such as a
 * claimed chip's. The space and the number are text, so a control or heading holding it is named
 * "Bob 2", and its text reads "Bob 2" too.
 */
export function ShownName({ person, truncate = false }: ShownNameProps) {
  if (truncate) {
    // In a flex row, a space of its own would be dropped, so it leads the number's text.
    return (
      <>
        <span className="min-w-0 truncate">{person.name}</span>
        {person.number !== null && (
          <span className={`shrink-0 whitespace-pre ${NUMBER_STYLE}`}> {person.number}</span>
        )}
      </>
    );
  }
  return (
    <>
      {person.name}
      {person.number !== null && (
        <>
          {' '}
          <span className={NUMBER_STYLE}>{person.number}</span>
        </>
      )}
    </>
  );
}
