import { useEffect, useId, useRef, useState, type SubmitEvent } from 'react';
import { X } from 'lucide-react';
import { Sheet } from '@/components/ui/Sheet';
import { Toast } from './Toast';
import type { Scheduler } from '@/utils/scheduler';
import { type Participant, type ParticipantId, participantId } from '@/domain/receipt/roomSnapshot';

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
  /** Adds the name you join with, or picks the person already named so. The sheet then closes. */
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
 * Why `name` can't join the bill, as the field says it, or `null` when it can: it needs a letter
 * or number, in any script, since a name without one names nobody.
 */
function refusal(name: string) {
  if (name.trim() === '') return "There's no name yet. Type your name to join.";
  if (participantId(name) === null) {
    return 'A name needs a letter or a number. Add one to join.';
  }
  return null;
}

/**
 * Who you are on the bill, in a sheet: the people on it, to choose from or remove, and a field to
 * join under a new name. A name that names nobody is refused beside the field, keeping what was
 * typed. Each change applies at once, so the sheet closes with Done, and closes itself, the way
 * Done does, once you've picked someone or joined.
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
  // Why the last name tried was refused, until the person changes it.
  const [refused, setRefused] = useState<string | null>(null);
  // What cancels a refusal waiting to be said.
  const cancelRefusal = useRef<(() => void) | undefined>(undefined);
  const messageId = useId();

  useEffect(() => () => cancelRefusal.current?.(), []);

  /** Clears the refusal, and says `why` after the gap, if the name is refused. */
  function refuse(why: string | null) {
    cancelRefusal.current?.();
    cancelRefusal.current = undefined;
    setRefused(null);
    if (why === null) return;
    cancelRefusal.current = scheduler.after(refusalGapMs, () => {
      cancelRefusal.current = undefined;
      setRefused(why);
    });
  }

  function submit(event: SubmitEvent<HTMLFormElement>, close: () => void) {
    event.preventDefault();
    const why = refusal(name);
    refuse(why);
    if (why !== null) return;
    onAdd(name);
    setName('');
    close();
  }

  return (
    <Sheet
      title="Who are you on this bill?"
      applies="atOnce"
      open={open}
      onClose={onClose}
      onGone={onGone}
      inFront={<Toast />}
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
                  className="min-h-11 flex-1 truncate text-left text-sm font-bold"
                  onClick={() => {
                    onSelect(person.id);
                    close();
                  }}
                >
                  {person.name}
                </button>
                {participants.length > 1 && (
                  <button
                    aria-label={`Remove ${person.name}`}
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
                className="min-h-11 input flex-1"
                aria-label="Your name"
                aria-invalid={refused !== null}
                aria-describedby={refused === null ? undefined : messageId}
                placeholder="Add your name…"
                value={name}
                onChange={(event) => {
                  setName(event.target.value);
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
          </form>
        </>
      )}
    </Sheet>
  );
}
