import { Trash2 } from 'lucide-react';
import {
  type KeyboardEvent,
  type RefObject,
  type SubmitEvent,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react';

import { Sheet } from '@/components/ui/Sheet';
import { type Participant, type ParticipantId, shownName } from '@/domain/receipt/roomSnapshot';
import type { Scheduler } from '@/utils/scheduler';

import { ShownName } from '../ShownName';
import { useRefusal } from '../useRefusal';
import { NameLine } from './NameLine';
import { addAdvice, peopleNameRefusal, renameAdvice } from './peopleNames';

type PeopleSheetProps = {
  /** Everyone on the bill, in the order they were added (#397). */
  readonly participants: readonly Participant[];
  /** Who this phone is, whose row a screen reader hears as "you", or `null` for nobody yet. */
  readonly youId: ParticipantId | null;
  /** Whether the sheet is up; `Sheet` says how it opens and closes. */
  readonly open: boolean;
  readonly onClose: () => void;
  readonly onGone: () => void;
  /** Adds someone with `name`, as another person when the name is someone else's. */
  readonly onAdd: (name: string) => void;
  /** Gives the person `id` the name `name`, which they keep their claims under. */
  readonly onRename: (id: ParticipantId, name: string) => void;
  /** Removes the person `id` from the bill, with their claims, once asked. */
  readonly onRemove: (id: ParticipantId) => void;
  /**
   * What times the gap before a refusal is said again, as `useRefusal` asks. Pass the same one on
   * every render.
   */
  readonly scheduler: Pick<Scheduler, 'after'>;
  /** How long, in milliseconds, a refusal stays empty before it's said again. */
  readonly refusalGapMs: number;
};

/** Which row is open, and for what: renaming its person, or asking before removing them. */
type Opened = { readonly kind: 'renaming' | 'removing'; readonly id: ParticipantId } | null;

/**
 * The people on the bill, in a sheet titled "People on this bill" (#404): add someone, and rename or
 * remove anyone, yourself included. Each row is the person's name, full width; a tap opens the row
 * as its name's field, with Remove set apart from Cancel and Save, and Remove asks in the row before
 * it removes. A name someone else has gets the #401 advice under its field, and is saved or added
 * in one tap. Each change applies at once, so the sheet closes with Done. Choosing who you are is
 * the chooser's, not this sheet's.
 */
export function PeopleSheet({
  participants,
  youId,
  open,
  onClose,
  onGone,
  onAdd,
  onRename,
  onRemove,
  scheduler,
  refusalGapMs,
}: PeopleSheetProps) {
  const [opened, setOpened] = useState<Opened>(null);
  const hintId = useId();
  const { shown, rowRef, focusRow, addFieldRef } = useFocusAfter(participants, opened);

  function closeRow(id: ParticipantId) {
    setOpened(null);
    focusRow(id);
  }

  return (
    <Sheet
      title="People on this bill"
      applies="atOnce"
      open={open}
      onClose={onClose}
      onGone={onGone}
    >
      <p id={hintId} className="mb-2 text-[13px] text-slate-600">
        {participants.length === 0
          ? 'Nobody’s on this bill yet.'
          : 'Tap a name to rename or remove it.'}
      </p>
      <ul className="mb-4 flex flex-col gap-2">
        {participants.map((person) => (
          <li key={person.id}>
            {shown?.id === person.id && shown.kind === 'renaming' ? (
              <RenameRow
                person={person}
                isYou={person.id === youId}
                participants={participants}
                canRemove={participants.length > 1}
                onSave={(name) => {
                  onRename(person.id, name);
                  closeRow(person.id);
                }}
                onCancel={() => closeRow(person.id)}
                onRemove={() => setOpened({ kind: 'removing', id: person.id })}
                scheduler={scheduler}
                refusalGapMs={refusalGapMs}
              />
            ) : shown?.id === person.id && shown.kind === 'removing' ? (
              <RemoveQuestion
                person={person}
                onCancel={() => closeRow(person.id)}
                onRemove={() => {
                  onRemove(person.id);
                  setOpened(null);
                }}
              />
            ) : (
              <button
                ref={rowRef(person.id)}
                type="button"
                aria-expanded={false}
                aria-label={person.id === youId ? `${shownName(person)}, you` : undefined}
                aria-describedby={hintId}
                className={`flex min-h-12 w-full items-center rounded-[14px] border px-3 py-3 text-left text-[15px] leading-5 font-bold text-slate-900 ${person.id === youId ? 'border-indigo-300 bg-indigo-50' : 'border-slate-200 bg-white hover:bg-slate-50'}`}
                onClick={() => setOpened({ kind: 'renaming', id: person.id })}
              >
                <span className="min-w-0 break-words">
                  <ShownName person={person} />
                </span>
              </button>
            )}
          </li>
        ))}
      </ul>
      <AddSomeone
        fieldRef={addFieldRef}
        participants={participants}
        onAdd={onAdd}
        scheduler={scheduler}
        refusalGapMs={refusalGapMs}
      />
    </Sheet>
  );
}

/**
 * Where focus goes after a row closes: back to its name, on the person's own Save or Cancel, and to
 * the field that adds someone when the open row's person is removed, here or on another phone, so
 * focus is never lost to the page. A row whose person has gone reads as closed. `rowRef` gives each
 * row's name button the ref that focuses it as it comes back.
 */
function useFocusAfter(participants: readonly Participant[], opened: Opened) {
  const focusOn = useRef<ParticipantId | null>(null);
  const addFieldRef = useRef<HTMLInputElement>(null);
  const gone = opened !== null && !participants.some((person) => person.id === opened.id);

  useEffect(() => {
    if (gone) addFieldRef.current?.focus();
  }, [gone]);

  function rowRef(id: ParticipantId) {
    // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- A ref callback is given the DOM's own mutable element, which it focuses.
    return (button: HTMLButtonElement | null) => {
      if (button === null || focusOn.current !== id) return;
      focusOn.current = null;
      button.focus();
    };
  }

  return {
    shown: gone ? null : opened,
    rowRef,
    focusRow: (id: ParticipantId) => {
      focusOn.current = id;
    },
    addFieldRef,
  };
}

type RenameRowProps = {
  readonly person: Participant;
  readonly isYou: boolean;
  readonly participants: readonly Participant[];
  /** Whether Remove is offered: not for the only person, since a bill needs someone. */
  readonly canRemove: boolean;
  readonly onSave: (name: string) => void;
  readonly onCancel: () => void;
  readonly onRemove: () => void;
  readonly scheduler: Pick<Scheduler, 'after'>;
  readonly refusalGapMs: number;
};

/**
 * A row opened to rename its person: the field, holding their name, selected; the line kept under
 * it for the advice or a refusal; then Remove, apart, and Cancel and Save. Escape cancels the row,
 * not the sheet. A refused name keeps what was typed, and the person keeps their name.
 */
function RenameRow({
  person,
  isYou,
  participants,
  canRemove,
  onSave,
  onCancel,
  onRemove,
  scheduler,
  refusalGapMs,
}: RenameRowProps) {
  const [name, setName] = useState(person.name);
  const { refused, refuse } = useRefusal(scheduler, refusalGapMs);
  const fieldRef = useRef<HTMLInputElement>(null);
  const fieldId = useId();
  const lineId = useId();

  useEffect(() => fieldRef.current?.select(), []);

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const why = peopleNameRefusal(name, 'save');
    refuse(why);
    if (why === null) onSave(name.trim());
  }

  function cancelOnEscape(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    onCancel();
  }

  return (
    <form
      noValidate
      className="rounded-[14px] border border-indigo-300 bg-white p-2.5"
      onSubmit={submit}
    >
      <label htmlFor={fieldId} className="block text-[13px] font-bold break-words text-slate-700">
        {isYou ? 'Your name' : `New name for ${shownName(person)}`}
      </label>
      <input
        ref={fieldRef}
        id={fieldId}
        autoComplete="off"
        enterKeyHint="done"
        aria-invalid={refused !== null}
        aria-describedby={lineId}
        className="mt-1.5 min-h-12 w-full rounded-xl border-2 border-slate-300 bg-white px-3 text-[15px] text-slate-900 outline-none focus:border-indigo-500 aria-[invalid=true]:border-rose-600"
        value={name}
        onChange={(event) => {
          setName(event.target.value);
          refuse(null);
        }}
        onKeyDown={cancelOnEscape}
      />
      <NameLine
        id={lineId}
        refused={refused}
        advice={renameAdvice(participants, person.id, name)}
        whom={isYou ? 'you' : 'them'}
      />
      <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
        {canRemove ? (
          <button
            type="button"
            aria-label={`Remove ${shownName(person)}`}
            className="flex min-h-12 items-center gap-1.5 rounded-xl px-2 text-sm font-bold text-rose-700 hover:bg-rose-50"
            onClick={onRemove}
          >
            <Trash2 size={18} aria-hidden="true" />
            Remove
          </button>
        ) : (
          <span />
        )}
        <span className="ml-auto flex gap-2">
          <button
            type="button"
            className="min-h-12 rounded-xl border border-slate-200 bg-white px-4 text-sm font-bold text-slate-700 hover:bg-slate-50"
            onClick={onCancel}
          >
            Cancel
          </button>
          <button
            type="submit"
            className="min-h-12 rounded-xl bg-indigo-600 px-4 text-sm font-bold text-white hover:bg-indigo-700"
          >
            Save
          </button>
        </span>
      </div>
    </form>
  );
}

type RemoveQuestionProps = {
  readonly person: Participant;
  readonly onCancel: () => void;
  readonly onRemove: () => void;
};

/**
 * Asks, in the row, before removing `person`: their claims go with them, and undo can't bring them
 * back, since their id is never made again. Focus moves to the question as it appears, so a screen
 * reader hears it.
 */
function RemoveQuestion({ person, onCancel, onRemove }: RemoveQuestionProps) {
  const questionRef = useRef<HTMLParagraphElement>(null);
  const questionId = useId();
  useEffect(() => questionRef.current?.focus(), []);
  return (
    <fieldset
      aria-labelledby={questionId}
      className="m-0 min-w-0 rounded-[14px] border border-rose-200 bg-rose-50 p-3"
    >
      <p
        ref={questionRef}
        id={questionId}
        tabIndex={-1}
        className="mb-2 text-sm leading-5 break-words text-slate-800 outline-none"
      >
        Remove{' '}
        <strong className="font-bold text-slate-900">
          <ShownName person={person} />
        </strong>{' '}
        from the bill? Their claims go too, and can’t be brought back.
      </p>
      <div className="flex justify-end gap-2">
        <button
          type="button"
          className="min-h-12 rounded-xl border border-slate-200 bg-white px-4 text-sm font-bold text-slate-700 hover:bg-slate-50"
          onClick={onCancel}
        >
          Cancel
        </button>
        <button
          type="button"
          className="min-h-12 rounded-xl bg-rose-700 px-4 text-sm font-bold text-white hover:bg-rose-800"
          onClick={onRemove}
        >
          Remove
        </button>
      </div>
    </fieldset>
  );
}

type AddSomeoneProps = {
  readonly fieldRef: RefObject<HTMLInputElement | null>;
  readonly participants: readonly Participant[];
  readonly onAdd: (name: string) => void;
  readonly scheduler: Pick<Scheduler, 'after'>;
  readonly refusalGapMs: number;
};

/**
 * The field that adds someone, under the list, with the line kept under it for the advice or a
 * refusal. A name someone else has is added in one tap, as another person shown with a number.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- React's `RefObject` holds a mutable `current` the field's ref is written to, which a readonly type can't be.
function AddSomeone({ fieldRef, participants, onAdd, scheduler, refusalGapMs }: AddSomeoneProps) {
  const [name, setName] = useState('');
  const { refused, refuse } = useRefusal(scheduler, refusalGapMs);
  const fieldId = useId();
  const lineId = useId();

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const why = peopleNameRefusal(name, 'add');
    refuse(why);
    if (why !== null) return;
    onAdd(name.trim());
    setName('');
  }

  return (
    <form noValidate className="border-t border-slate-100 pt-4" onSubmit={submit}>
      <label htmlFor={fieldId} className="block text-[13px] font-bold text-slate-700">
        Add someone
      </label>
      <div className="mt-1.5 flex gap-2">
        <input
          ref={fieldRef}
          id={fieldId}
          autoComplete="off"
          enterKeyHint="done"
          aria-invalid={refused !== null}
          aria-describedby={lineId}
          className="min-h-12 min-w-0 flex-1 rounded-xl border-2 border-slate-300 bg-white px-3 text-[15px] text-slate-900 outline-none focus:border-indigo-500 aria-[invalid=true]:border-rose-600"
          value={name}
          onChange={(event) => {
            setName(event.target.value);
            refuse(null);
          }}
        />
        <button
          type="submit"
          className="min-h-12 shrink-0 rounded-xl bg-indigo-600 px-4 text-sm font-bold text-white hover:bg-indigo-700"
        >
          Add
        </button>
      </div>
      <NameLine id={lineId} refused={refused} advice={addAdvice(participants, name)} whom="them" />
    </form>
  );
}
