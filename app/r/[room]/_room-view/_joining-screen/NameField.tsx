import { useId, type Ref } from 'react';
import type { Participant } from '@/domain/receipt/roomSnapshot';

type NameFieldProps = {
  readonly name: string;
  readonly onChange: (name: string) => void;
  /**
   * Whom the person said they aren't, when they have, so the field asks how to tell them apart:
   * someone on the receipt with the same name.
   */
  readonly apartFrom: Participant | null;
  /** Why the last name tried was refused, until the person changes it. */
  readonly refused: string | null;
  /** Whether "Remember my name on this phone" is ticked. */
  readonly remember: boolean;
  readonly onRememberChange: (remember: boolean) => void;
  /** The text field, for focus to move to. */
  readonly ref: Ref<HTMLInputElement>;
};

/**
 * The joining screen's field for your name, with Join beside it, which submits the form it's in.
 * It's labelled "Your name", or, once the person has said they aren't someone with the same name,
 * asks how to tell them apart, with a hint. A refusal shows beside it. Under it, a box asks this
 * phone to remember the name, so joining another receipt offers it.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- React's `Ref` holds a mutable `current` the input's ref is written to, which a readonly type can't be.
export function NameField({
  name,
  onChange,
  apartFrom,
  refused,
  remember,
  onRememberChange,
  ref,
}: NameFieldProps) {
  const fieldId = useId();
  const hintId = useId();
  const refusalId = useId();
  const describedBy = [apartFrom === null ? '' : hintId, refused === null ? '' : refusalId]
    .filter((id) => id !== '')
    .join(' ');

  return (
    <div className="flex flex-col gap-2.5">
      <label htmlFor={fieldId} className="text-sm font-bold text-slate-700">
        {apartFrom === null
          ? 'Your name'
          : `How should we tell you apart from the other ${apartFrom.name}?`}
      </label>
      {apartFrom !== null && (
        <p id={hintId} className="-mt-1 text-[13px] leading-snug text-slate-600">
          Add a last initial or a nickname, so everyone can tell you apart.
        </p>
      )}
      <div className="flex gap-2">
        <input
          ref={ref}
          id={fieldId}
          autoComplete="name"
          enterKeyHint="go"
          aria-invalid={refused !== null}
          aria-describedby={describedBy === '' ? undefined : describedBy}
          className="min-h-12 min-w-0 flex-1 rounded-[14px] border-2 border-slate-300 bg-white px-3.5 text-base text-slate-900 outline-none focus:border-indigo-500 aria-[invalid=true]:border-rose-600"
          value={name}
          onChange={(event) => onChange(event.target.value)}
        />
        <button
          type="submit"
          className="min-h-12 shrink-0 rounded-[14px] bg-slate-900 px-4.5 text-[15px] font-extrabold text-white hover:bg-slate-800"
        >
          Join
        </button>
      </div>
      {/* Always there, so a screen reader hears a refusal as it appears. Empty, it takes no room,
          not even the gap above it. */}
      <p
        id={refusalId}
        aria-live="polite"
        className="text-sm font-semibold text-rose-700 empty:-mt-2.5"
      >
        {refused}
      </p>
      {/* The label is the box's target, 44px tall and as wide as its words. */}
      <label className="flex min-h-11 items-center gap-2.5 self-start text-sm font-semibold text-slate-700">
        <input
          type="checkbox"
          checked={remember}
          onChange={(event) => onRememberChange(event.target.checked)}
          className="size-5.5 shrink-0 accent-slate-900"
        />
        Remember my name on this phone
      </label>
    </div>
  );
}
