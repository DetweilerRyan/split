import { type SubmitEvent, useEffect, useId, useRef, useState } from 'react';

import type { Participant } from '@/domain/receipt/roomSnapshot';
import type { Scheduler } from '@/utils/scheduler';

import { useRefusal } from '../useRefusal';
import { NameLine } from './NameLine';
import { BAR_ACTION, PageBar, type PageConnection } from './PageBar';
import { addAdvice, peopleNameRefusal } from './peopleNames';

type AddSomeonePageProps = {
  /** Everyone on the bill, in the order they were added (#397), as the room has them now. */
  readonly participants: readonly Participant[];
  /** Leaves for the People page, discarding a name typed, without asking. */
  readonly onCancel: () => void;
  /** Adds someone named `name`, as another person when the name is someone else's, then leaves. */
  readonly onAdd: (name: string) => void;
  /**
   * What times the gap before a refusal is said again, as `useRefusal` asks. Pass the same one on
   * every render.
   */
  readonly scheduler: Pick<Scheduler, 'after'>;
  /** How long, in milliseconds, a refusal stays empty before it's said again. */
  readonly refusalGapMs: number;
  readonly connection: PageConnection;
};

/**
 * Adding someone (#404), a page of its own under the People page: Cancel, "Add someone" and Add at
 * the top, above the on-screen keyboard, then the name's field, focused at once, since typing is
 * all the page is for, and the line kept under it. Add, or the keyboard's Done, adds. A name
 * someone else has gets the #401 advice, and is added in one tap, as another person.
 */
export function AddSomeonePage({
  participants,
  onCancel,
  onAdd,
  scheduler,
  refusalGapMs,
  connection,
}: AddSomeonePageProps) {
  const [name, setName] = useState('');
  const { refused, refuse } = useRefusal(scheduler, refusalGapMs);
  const fieldRef = useRef<HTMLInputElement>(null);
  const formId = useId();
  const fieldId = useId();
  const lineId = useId();

  useEffect(() => fieldRef.current?.focus(), []);

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const why = peopleNameRefusal(name, 'add');
    refuse(why);
    if (why === null) onAdd(name.trim());
  }

  return (
    <div className="flex min-h-dvh flex-col bg-white">
      <PageBar
        start={
          <button type="button" className={BAR_ACTION} onClick={onCancel}>
            Cancel
          </button>
        }
        title="Add someone"
        connection={connection}
        focusOnShow={false}
        end={
          <button type="submit" form={formId} className={`${BAR_ACTION} font-extrabold`}>
            Add
          </button>
        }
      />
      <form id={formId} noValidate className="flex flex-col px-4 pt-3 pb-6" onSubmit={submit}>
        <label htmlFor={fieldId} className="text-[13px] leading-[18px] font-bold text-slate-700">
          Name
        </label>
        <input
          ref={fieldRef}
          id={fieldId}
          autoComplete="off"
          enterKeyHint="done"
          aria-invalid={refused !== null}
          aria-describedby={lineId}
          className="mt-1.5 min-h-12 w-full rounded-xl border-2 border-slate-300 bg-white px-3 text-base text-slate-900 outline-none focus:border-indigo-500 aria-[invalid=true]:border-rose-600"
          value={name}
          onChange={(event) => {
            setName(event.target.value);
            refuse(null);
          }}
        />
        <NameLine
          id={lineId}
          refused={refused}
          advice={addAdvice(participants, name)}
          whom="them"
        />
      </form>
    </div>
  );
}
