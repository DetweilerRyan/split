import { useEffect, useId, useRef } from 'react';

import type { Participant } from '@/domain/receipt/roomSnapshot';

import { ShownName } from '../ShownName';

type RemoveQuestionProps = {
  readonly person: Pick<Participant, 'name' | 'number'>;
  readonly onCancel: () => void;
  readonly onRemove: () => void;
};

/**
 * Asks before removing `person`, in the place of the button that asked: their claims go with them,
 * and undo can't bring them back, since their id is never made again. Focus moves to the question as
 * it appears, so a screen reader hears it.
 */
export function RemoveQuestion({ person, onCancel, onRemove }: RemoveQuestionProps) {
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
      <div className="flex flex-wrap justify-end gap-2">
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
