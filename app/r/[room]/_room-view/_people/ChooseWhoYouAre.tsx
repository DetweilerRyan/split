import { Users } from 'lucide-react';

import { Sheet } from '@/components/ui/Sheet';
import type { ParticipantId } from '@/domain/receipt/participantId';
import type { Participant } from '@/domain/receipt/roomSnapshot';

import { ShownName } from '../ShownName';

type ChooseWhoYouAreProps = {
  /** Everyone on the bill, in the order they were added (#397). */
  readonly participants: readonly Participant[];
  /** Who this phone is now, marked "You, on this phone", or `null` for nobody. */
  readonly youId: ParticipantId | null;
  /** Whether the sheet is up; `Sheet` says how it opens and closes. */
  readonly open: boolean;
  readonly onClose: () => void;
  readonly onGone: () => void;
  /** Makes this phone the person picked. The sheet then closes. */
  readonly onSelect: (id: ParticipantId) => void;
  /** Asks for "People on this bill", for someone not on the list. The sheet then closes first. */
  readonly onPeople: () => void;
};

/**
 * "Change who you are" (#404): the people on the bill, full width, to pick from. A tap picks and
 * closes. Your own row is tinted and says "You, on this phone" on a second line, so the mark takes
 * no width from the name. Someone not listed is pointed to People, where they add themselves, then
 * pick. It applies nothing until a pick, so it has a close button.
 */
export function ChooseWhoYouAre({
  participants,
  youId,
  open,
  onClose,
  onGone,
  onSelect,
  onPeople,
}: ChooseWhoYouAreProps) {
  return (
    <Sheet
      title="Who are you on this bill?"
      applies="nothing"
      open={open}
      onClose={onClose}
      onGone={onGone}
    >
      {({ close }) => (
        <>
          {participants.length === 0 ? (
            <p className="mb-2 text-sm text-slate-700">Nobody’s on this bill yet.</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {participants.map((person) => {
                const you = person.id === youId;
                return (
                  <li key={person.id}>
                    <button
                      type="button"
                      aria-current={you ? 'true' : undefined}
                      className={`flex min-h-12 w-full flex-col justify-center rounded-[14px] border px-3 py-2.5 text-left ${you ? 'border-indigo-300 bg-indigo-50' : 'border-slate-200 bg-white hover:bg-slate-50'}`}
                      onClick={() => {
                        onSelect(person.id);
                        close();
                      }}
                    >
                      <span className="text-[15px] leading-5 font-bold break-words text-slate-900">
                        <ShownName person={person} />
                      </span>
                      {you && (
                        <span className="text-xs leading-4 font-semibold text-indigo-700">
                          You, on this phone
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          <div className="mt-4 flex items-center justify-between gap-3 border-t border-slate-100 pt-3">
            <p className="text-sm text-slate-700">Not listed? Add yourself under People.</p>
            <button
              type="button"
              aria-label="People on this bill"
              className="inline-flex min-h-12 shrink-0 items-center gap-1.5 rounded-[14px] border border-indigo-300 bg-white px-3.5 text-sm font-extrabold text-indigo-700 hover:bg-indigo-50"
              onClick={() => {
                onPeople();
                close();
              }}
            >
              <Users size={18} aria-hidden="true" />
              People
            </button>
          </div>
        </>
      )}
    </Sheet>
  );
}
