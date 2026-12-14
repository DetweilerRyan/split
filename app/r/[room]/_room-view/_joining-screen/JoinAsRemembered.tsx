import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  type Participant,
  type ParticipantId,
  findParticipant,
} from '@/domain/receipt/roomSnapshot';
import { IsThatYouSheet } from './IsThatYouSheet';
import { initial } from './NameRow';

/** The sheet asking whether the person joining is `person`: up, or on its way out. */
type Asking = { readonly person: Participant; readonly open: boolean };

type JoinAsRememberedProps = {
  /** The name this phone remembers for the person joining. */
  readonly name: string;
  /** The line saying which receipt is being joined, under the heading. */
  readonly receiptLine: ReactNode;
  /** The people on the receipt, so a name already on it asks whether it's them. */
  readonly people: readonly Participant[];
  /** Joins as someone already on the receipt with the name, once they've said it's them. */
  readonly onJoinAs: (id: ParticipantId) => void;
  /** Joins with the name, which nobody on the receipt has. */
  readonly onJoinWithNewName: (name: string) => void;
  /**
   * Goes to "Who are you?" to choose another name: from "Use a different name", with `null`, or
   * from saying they're someone else with the same name, with whom to be told apart from.
   */
  readonly onDifferentName: (apartFrom: Participant | null) => void;
};

/**
 * The joining screen's question when this phone remembers a name and hasn't joined this receipt:
 * "Join as Big Mac Mia?", the receipt being joined, the name, and "Yes, join as Big Mac Mia" or "Use
 * a different name". Its heading takes focus as it opens.
 *
 * - **Yes, with a name nobody on the receipt has,** joins with it.
 * - **Yes, with a name already on the receipt,** asks in a sheet whether it's them, as typing it
 *   on "Who are you?" does. "No" goes to "Who are you?", to be told apart from them.
 * - **Use a different name** goes to "Who are you?".
 */
export function JoinAsRemembered({
  name,
  receiptLine,
  people,
  onJoinAs,
  onJoinWithNewName,
  onDifferentName,
}: JoinAsRememberedProps) {
  const [asking, setAsking] = useState<Asking | null>(null);
  // Whom the person said they aren't, so "Who are you?" asks how to tell them apart.
  const [apartFrom, setApartFrom] = useState<Participant | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);

  // The screen has opened, so focus moves to its heading.
  useEffect(() => headingRef.current?.focus(), []);

  function yes() {
    const person = findParticipant(people, name);
    if (person === undefined) onJoinWithNewName(name);
    else setAsking({ person, open: true });
  }

  return (
    <>
      <header className="flex flex-col gap-2">
        <h1
          ref={headingRef}
          tabIndex={-1}
          className="text-3xl leading-[1.15] font-extrabold break-words text-slate-900 outline-none"
        >
          Join as {name}?
        </h1>
        {receiptLine}
      </header>
      <div className="flex items-center gap-3.5 rounded-[18px] border border-slate-200 bg-white p-4">
        <span
          aria-hidden="true"
          className="grid size-13 shrink-0 place-items-center rounded-full bg-slate-700 text-[21px] font-extrabold text-white"
        >
          {/* Generated content, as on the names on the receipt, so it isn't read out. */}
          <span data-initial={initial(name)} className="before:content-[attr(data-initial)]" />
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="text-lg leading-snug font-extrabold break-words text-slate-900">
            {name}
          </span>
          <span className="text-[13px] leading-snug font-semibold text-slate-600">
            The name this phone remembers for you
          </span>
        </span>
      </div>
      <div className="flex flex-col gap-2.5">
        <button
          type="button"
          onClick={yes}
          className="min-h-13 rounded-[14px] bg-slate-900 px-4 py-3 text-base font-extrabold break-words text-white hover:bg-slate-800"
        >
          Yes, join as {name}
        </button>
        <button
          type="button"
          onClick={() => onDifferentName(null)}
          className="min-h-13 rounded-[14px] border border-slate-300 bg-white px-4 py-3 text-base font-extrabold text-slate-900 hover:bg-slate-50"
        >
          Use a different name
        </button>
      </div>
      {asking !== null && (
        <IsThatYouSheet
          person={asking.person}
          open={asking.open}
          onClose={() => setAsking({ ...asking, open: false })}
          onGone={() => {
            setAsking(null);
            if (apartFrom !== null) onDifferentName(apartFrom);
          }}
          onYes={() => onJoinAs(asking.person.id)}
          onDifferentPerson={() => setApartFrom(asking.person)}
          focusOnClose={undefined}
        />
      )}
    </>
  );
}
