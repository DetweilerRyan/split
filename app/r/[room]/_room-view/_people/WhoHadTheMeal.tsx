import { UserPlus, Users } from 'lucide-react';
import { type ReactNode, useId } from 'react';

import type { Participant } from '@/domain/receipt/roomSnapshot';
import { mergeClasses } from '@/utils/mergeClasses';

import { ShownName } from '../ShownName';

type WhoHadTheMealProps = {
  /** Everyone on the bill, in the order they were added (#397). */
  readonly participants: readonly Participant[];
  /** Opens "People on this bill". */
  readonly onPeople: () => void;
  /** Where the caller places it; merged with its own classes. */
  readonly className?: string | undefined;
};

/**
 * Who had the meal, under the restaurant's heading (#404): every name in full, as chips that wrap,
 * in the order people were added, then "People", which opens the sheet to add, rename or remove
 * them. With nobody on the bill yet, it says so, with "Add people". Someone added appears at the
 * end, and can start a line of chips, which the owner accepted on #410.
 */
export function WhoHadTheMeal({ participants, onPeople, className }: WhoHadTheMealProps) {
  const headingId = useId();
  return (
    <section
      aria-labelledby={headingId}
      className={mergeClasses('flex flex-col gap-1.5', className)}
    >
      <h2 id={headingId} className="text-[15px] font-extrabold text-slate-900">
        Who had the meal
      </h2>
      {participants.length === 0 ? (
        <div className="flex items-center justify-between gap-2.5 rounded-2xl border border-dashed border-slate-300 bg-white py-1 pr-1 pl-3.5">
          <p className="text-sm text-slate-700">Nobody’s on this bill yet.</p>
          <PeopleButton icon={<UserPlus size={18} aria-hidden="true" />} onClick={onPeople}>
            Add people
          </PeopleButton>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-1.5">
          {/* oxlint-disable-next-line jsx-a11y/no-redundant-roles -- `contents` lets the button wrap with the chips, and Safari drops a list's role from a `contents` box. */}
          <ul role="list" className="contents">
            {participants.map((person) => (
              <li
                key={person.id}
                className="max-w-full rounded-2xl border border-slate-200 bg-white px-3 py-1.5 text-sm leading-5 font-bold break-words text-slate-800"
              >
                <ShownName person={person} />
              </li>
            ))}
          </ul>
          <PeopleButton
            icon={<Users size={18} aria-hidden="true" />}
            label="People on this bill"
            onClick={onPeople}
          >
            People
          </PeopleButton>
        </div>
      )}
    </section>
  );
}

type PeopleButtonProps = {
  readonly icon: ReactNode;
  /** Its accessible name, when longer than what it shows, which it starts with. */
  readonly label?: string;
  readonly onClick: () => void;
  readonly children: string;
};

/** The labelled button that opens "People on this bill", 48px tall. */
function PeopleButton({ icon, label, onClick, children }: PeopleButtonProps) {
  return (
    <button
      type="button"
      aria-label={label}
      className="inline-flex min-h-12 shrink-0 items-center gap-1.5 rounded-[14px] border border-indigo-300 bg-white px-3.5 text-sm font-extrabold text-indigo-700 hover:bg-indigo-50"
      onClick={onClick}
    >
      {icon}
      {children}
    </button>
  );
}
