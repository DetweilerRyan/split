import { X } from 'lucide-react';
import { useEffect, useId, useRef, useState, type SubmitEvent } from 'react';

import { Sheet } from '@/components/ui/Sheet';
import {
  type Participant,
  type ParticipantId,
  findParticipant,
  shownName,
} from '@/domain/receipt/roomSnapshot';
import { joiningAsAnother } from '@/domain/room/shownNames';
import type { Scheduler } from '@/utils/scheduler';

import { nameRefusal } from './nameRefusal';
import { SameNameAdvice } from './SameNameAdvice';
import { ShownName } from './ShownName';
import { Toast } from './Toast';
import { useRefusal } from './useRefusal';

type IdentityModalProps = {
  readonly participants: readonly Participant[];
  readonly activeId: ParticipantId | null;
  /** Whether the sheet is up; `Sheet` says how it opens and closes. */
  readonly open: boolean;
  /** Called when the person closes the sheet: with Done, a swipe, a choice or a join. */
  readonly onClose: () => void;
  readonly onGone: () => void;
  /** Makes the person you pick who you are. The sheet then closes. */
  readonly onSelect: (id: ParticipantId) => void;
  /** Adds a person with the name you join with, as another person when it's shared. */
  readonly onAdd: (name: string) => void;
  readonly onRemove: (id: ParticipantId) => void;
  /**
   * What times the gap before a refusal is said again. The component names no browser global, so
   * it waits on the room's scheduler rather than the next animation frame. Pass the same one on
   * every render.
   */
  readonly scheduler: Pick<Scheduler, 'after'>;
  /**
   * How long, in milliseconds, the refusal beside the field stays empty before it's said, so a
   * screen reader hears the same refusal again when Join is pressed again: the region must see the
   * message go and come back, not stay the same.
   */
  readonly refusalGapMs: number;
};

/**
 * Who you are on the bill, in a sheet: the people on it, to choose from or remove, and a field to
 * join under a new name. A name that names nobody is refused beside the field, keeping what was
 * typed. A name someone on the receipt is shown by asks, under the field, whether it's them, as the
 * joining screen's "Is that you?" does: yes picks them, and no joins as another person with the
 * name, shown with a number (#401). Each change applies at once, so the sheet closes with Done,
 * and closes itself, the way Done does, once you've picked someone or joined.
 */
export function IdentityModal({
  participants,
  activeId,
  open,
  onClose,
  onGone,
  onSelect,
  onAdd,
  onRemove,
  scheduler,
  refusalGapMs,
}: IdentityModalProps) {
  const [name, setName] = useState('');
  const { sameAs, numberWhenAsked, ask, fieldRef } = useAskedAbout(participants);
  const { refused, refuse } = useRefusal(scheduler, refusalGapMs);
  const messageId = useId();

  function join(joinedName: string, close: () => void) {
    onAdd(joinedName);
    setName('');
    close();
  }

  function submit(event: SubmitEvent<HTMLFormElement>, close: () => void) {
    event.preventDefault();
    const why = nameRefusal(name);
    refuse(why);
    if (why !== null) return;
    const person = findParticipant(participants, name);
    if (person !== undefined) {
      ask(person);
      return;
    }
    join(name, close);
  }

  return (
    <Sheet
      title="Who are you on this bill?"
      applies="atOnce"
      open={open}
      onClose={onClose}
      onGone={onGone}
      inFront={<Toast over="aSheet" />}
    >
      {({ close }) => (
        <>
          <div className="mb-4 grid grid-cols-2 gap-2">
            {participants.map((person) => (
              <div
                key={person.id}
                className={`flex items-center justify-between rounded-xl border pl-2 ${person.id === activeId ? 'border-indigo-300 bg-indigo-50' : 'border-slate-200'}`}
              >
                <button
                  className="flex min-h-11 min-w-0 flex-1 items-center text-left text-sm font-bold"
                  onClick={() => {
                    onSelect(person.id);
                    close();
                  }}
                >
                  <ShownName person={person} truncate />
                </button>
                {participants.length > 1 && (
                  <button
                    aria-label={`Remove ${shownName(person)}`}
                    className="flex size-11 shrink-0 items-center justify-center text-slate-400 hover:text-rose-600"
                    onClick={() => onRemove(person.id)}
                  >
                    <X size={14} />
                  </button>
                )}
              </div>
            ))}
            {participants.length === 0 && (
              <p className="col-span-2 text-sm text-slate-500">
                Add the first person to this receipt.
              </p>
            )}
          </div>
          <form
            className="border-t border-slate-100 pt-4"
            noValidate
            onSubmit={(event) => submit(event, close)}
          >
            <div className="flex gap-2">
              <input
                ref={fieldRef}
                className="min-h-11 input flex-1"
                aria-label="Your name"
                aria-invalid={refused !== null}
                aria-describedby={refused === null ? undefined : messageId}
                placeholder="Add your name…"
                value={name}
                onChange={(event) => {
                  setName(event.target.value);
                  ask(null);
                  refuse(null);
                }}
              />
              <button className="button-primary min-h-11" type="submit">
                Join
              </button>
            </div>
            {/* Always there, so a screen reader hears a refusal as it appears. */}
            <p
              id={messageId}
              aria-live="polite"
              className="mt-2 text-sm font-semibold text-rose-700"
            >
              {refused}
            </p>
            {sameAs !== undefined && (
              <SameNameQuestion
                person={sameAs}
                another={joiningAsAnother(
                  participants,
                  { name: sameAs.name, number: numberWhenAsked },
                  name,
                )}
                onYes={() => {
                  onSelect(sameAs.id);
                  close();
                }}
                onJoinAsAnother={(another) => join(another.name, close)}
              />
            )}
          </form>
        </>
      )}
    </Sheet>
  );
}

/**
 * The person on the receipt shown by the name joined with, asked about until the name changes, read
 * from the receipt as it is now, and the number they were shown with when asked, which decides the
 * name "No" joins with. If they're removed meanwhile, the question goes, and focus moves to the
 * name field, `fieldRef`'s, which it would otherwise lose.
 */
function useAskedAbout(participants: readonly Participant[]) {
  const [asked, ask] = useState<Participant | null>(null);
  const sameAs = asked === null ? undefined : participants.find((person) => person.id === asked.id);
  const gone = asked !== null && sameAs === undefined;
  const fieldRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (gone) fieldRef.current?.focus();
  }, [gone]);
  return { sameAs, numberWhenAsked: asked?.number ?? null, ask, fieldRef };
}

type SameNameQuestionProps = {
  /** The person on the receipt shown by the name joined with. */
  readonly person: Participant;
  /** Who joining as someone else with the name makes them. */
  readonly another: Pick<Participant, 'name' | 'number'>;
  readonly onYes: () => void;
  readonly onJoinAsAnother: (another: Pick<Participant, 'name' | 'number'>) => void;
};

/**
 * Whether the person joining is `person`, asked under the field when Join names someone on the
 * receipt, with what they'd be shown as if not. Focus moves to its question as it appears, so a
 * screen reader hears it.
 */
function SameNameQuestion({ person, another, onYes, onJoinAsAnother }: SameNameQuestionProps) {
  const questionRef = useRef<HTMLParagraphElement>(null);
  const questionId = useId();
  useEffect(() => questionRef.current?.focus(), [person.id]);
  return (
    <fieldset
      aria-labelledby={questionId}
      className="m-0 flex min-w-0 flex-col gap-3 border-0 p-0 pt-1"
    >
      <p
        ref={questionRef}
        id={questionId}
        tabIndex={-1}
        className="text-[15px] leading-snug font-extrabold text-slate-900 outline-none"
      >
        There's already a <ShownName person={person} /> on this receipt. Is that you?
      </p>
      <SameNameAdvice another={another} />
      <div className="flex flex-col gap-2">
        <button
          type="button"
          className="min-h-11 rounded-xl bg-slate-900 px-4 py-2 text-sm font-extrabold break-words text-white hover:bg-slate-800"
          onClick={onYes}
        >
          Yes, I'm that {shownName(person)}
        </button>
        <button
          type="button"
          className="min-h-11 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-extrabold break-words text-slate-900 hover:bg-slate-50"
          onClick={() => onJoinAsAnother(another)}
        >
          No, join as another {another.name}
        </button>
      </div>
    </fieldset>
  );
}
