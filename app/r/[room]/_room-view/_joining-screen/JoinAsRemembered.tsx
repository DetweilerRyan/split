import { useEffect, useRef, type ReactNode } from 'react';
import { type Participant, shownName } from '@/domain/receipt/roomSnapshot';
import { SameNameAdvice } from '../SameNameAdvice';
import { ShownName } from '../ShownName';
import { type Here, PersonCircle, hereWords, initial } from './NameRow';

/**
 * The name this phone remembers, as the receipt has it now:
 *
 * - **`newName`:** nobody on the receipt has it, so yes joins with it.
 * - **`onReceipt`:** `person` on the receipt is shown by it, so the screen asks whether that's
 *   them, and shows them as the names on "Who are you?" do, marked when someone is using them.
 *   `another` is who joining as someone else with the name makes them.
 */
export type RememberedOnReceipt =
  | { readonly kind: 'newName'; readonly name: string }
  | {
      readonly kind: 'onReceipt';
      readonly person: Participant;
      readonly here: Here;
      readonly another: Pick<Participant, 'name' | 'number'>;
    };

type JoinAsRememberedProps = {
  readonly remembered: RememberedOnReceipt;
  /** The line saying which receipt is being joined, under the heading. */
  readonly receiptLine: ReactNode;
  /** Joins with the name: as the person on the receipt who has it, or as a new name. */
  readonly onYes: () => void;
  /** Joins as another person with the name on the receipt, `another`. */
  readonly onJoinAsAnother: (another: Pick<Participant, 'name' | 'number'>) => void;
  /** Goes to "Who are you?" to choose another name, from "Use a different name". */
  readonly onDifferentName: () => void;
};

/**
 * The joining screen's question when this phone remembers a name and hasn't joined this receipt.
 * Its heading takes focus as it opens. Under the receipt being joined, a card shows the name.
 *
 * - **A name nobody on the receipt has** asks "Join as Big Mac Mia?", with "Yes, join as Big Mac
 *   Mia", which joins with it, or "Use a different name".
 * - **A name already on the receipt** asks at once whether it's them: "Bob is already on this
 *   receipt. Is that you?", with Bob as the receipt shows him, and what they'd be shown as if
 *   they're someone else, such as "Bob 2". "Yes, I'm that Bob" joins as him; "No, join as another
 *   Bob" joins at once as another Bob; or "Use a different name".
 *
 * "Use a different name" goes to "Who are you?".
 */
export function JoinAsRemembered({
  remembered,
  receiptLine,
  onYes,
  onJoinAsAnother,
  onDifferentName,
}: JoinAsRememberedProps) {
  const headingRef = useRef<HTMLHeadingElement>(null);

  // The screen has opened, so focus moves to its heading.
  useEffect(() => headingRef.current?.focus(), []);

  return (
    <>
      <header className="flex flex-col gap-2">
        <h1
          ref={headingRef}
          tabIndex={-1}
          className="text-3xl leading-[1.15] font-extrabold break-words text-slate-900 outline-none"
        >
          {remembered.kind === 'onReceipt' ? (
            <>
              <ShownName person={remembered.person} /> is already on this receipt. Is that you?
            </>
          ) : (
            `Join as ${remembered.name}?`
          )}
        </h1>
        {receiptLine}
      </header>
      <NameCard remembered={remembered} />
      {remembered.kind === 'onReceipt' && <SameNameAdvice another={remembered.another} />}
      <div className="flex flex-col gap-2.5">
        {remembered.kind === 'onReceipt' ? (
          <>
            <button type="button" onClick={onYes} className={answerStyles.yes}>
              Yes, I'm that {shownName(remembered.person)}
            </button>
            <button
              type="button"
              onClick={() => onJoinAsAnother(remembered.another)}
              className={answerStyles.other}
            >
              No, join as another {remembered.another.name}
            </button>
          </>
        ) : (
          <button type="button" onClick={onYes} className={answerStyles.yes}>
            Yes, join as {remembered.name}
          </button>
        )}
        <button type="button" onClick={onDifferentName} className={answerStyles.other}>
          Use a different name
        </button>
      </div>
    </>
  );
}

/** How the answers look: yes in slate-900, the others outlined. Each wraps a long name. */
const answerStyles = {
  yes: 'min-h-13 rounded-[14px] bg-slate-900 px-4 py-3 text-base font-extrabold break-words text-white hover:bg-slate-800',
  other:
    'min-h-13 rounded-[14px] border border-slate-300 bg-white px-4 py-3 text-base font-extrabold break-words text-slate-900 hover:bg-slate-50',
} as const;

/**
 * The name this phone remembers, in a card: a person on the receipt in their colour, marked when
 * someone is using them, which a screen reader hears after the name; or a new name in slate, since
 * it has no colour until someone joins with it.
 */
function NameCard({ remembered }: { readonly remembered: RememberedOnReceipt }) {
  return (
    <div className="flex items-center gap-3.5 rounded-[18px] border border-slate-200 bg-white p-4">
      {remembered.kind === 'onReceipt' ? (
        <PersonCircle person={remembered.person} here={remembered.here} size="card" />
      ) : (
        <span
          aria-hidden="true"
          className="grid size-13 shrink-0 place-items-center rounded-full bg-slate-700 text-[21px] font-extrabold text-white"
        >
          {/* Generated content, as on the names on the receipt, so it isn't read out. */}
          <span
            data-initial={initial(remembered.name)}
            className="before:content-[attr(data-initial)]"
          />
        </span>
      )}
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-lg leading-snug font-extrabold break-words text-slate-900">
          {remembered.kind === 'onReceipt' ? (
            <>
              <ShownName person={remembered.person} />
              <span className="sr-only">{hereWords[remembered.here]}</span>
            </>
          ) : (
            remembered.name
          )}
        </span>
        <span className="text-[13px] leading-snug font-semibold text-slate-600">
          The name this phone remembers for you
        </span>
      </span>
    </div>
  );
}
