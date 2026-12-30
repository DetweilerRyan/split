import { ChevronRight, Plus } from 'lucide-react';
import { useEffect, useRef } from 'react';

import type { ParticipantId } from '@/domain/receipt/participantId';
import type { Participant } from '@/domain/receipt/roomSnapshot';

import { PersonCircle } from '../PersonCircle';
import { RoomLink } from '../RoomLink';
import { ShownName } from '../ShownName';
import { BackButton, PageBar, type PageConnection } from './PageBar';

type PeoplePageProps = {
  /** Everyone on the bill, in the order they were added (#397). */
  readonly participants: readonly Participant[];
  /** Who this phone is, whose row says "You, on this phone", or `null` for nobody yet. */
  readonly youId: ParticipantId | null;
  /** Leaves for the room, where it was scrolled to. */
  readonly onBack: () => void;
  /** The address of the person `id`'s page. */
  readonly personHref: (id: ParticipantId) => string;
  /** The address of the page that adds someone. */
  readonly addHref: string;
  /**
   * Whose page this one was reached back from, whose row takes focus as it opens, so a keyboard or
   * screen reader carries on from where it was; `null` when it was reached from elsewhere, and its
   * heading takes focus.
   */
  readonly returnedFrom: ParticipantId | null;
  readonly connection: PageConnection;
};

/**
 * "People on this bill" (#404), a page of its own under the room, as the bill-splitting apps have
 * it: Back, then everyone in the order they were added, each a link to their own page, where
 * they're renamed or removed, then "Add someone". Each row starts with the person's circle, as the
 * joining screen draws it: their initial in their colour, hidden from screen readers beside the
 * name. Two people with the same initial are told apart by their names, "Bob" and "Bob 2". Your own row is tinted and says "You, on this
 * phone" on a second line, as the chooser marks it. The list follows the room live.
 */
export function PeoplePage({
  participants,
  youId,
  onBack,
  personHref,
  addHref,
  returnedFrom,
  connection,
}: PeoplePageProps) {
  const returnRow = useRef<HTMLAnchorElement>(null);
  useEffect(() => returnRow.current?.focus(), []);
  return (
    <div className="flex min-h-dvh flex-col bg-white">
      <PageBar
        start={<BackButton onBack={onBack} />}
        title="People on this bill"
        connection={connection}
        focusOnShow={!participants.some(({ id }) => id === returnedFrom)}
      />
      <div className="px-4 pt-2 pb-6">
        {participants.length === 0 ? (
          <p className="py-3 text-sm text-slate-700">Nobody’s on this bill yet.</p>
        ) : (
          <ul>
            {participants.map((person) => {
              const you = person.id === youId;
              return (
                <li key={person.id}>
                  <RoomLink
                    ref={person.id === returnedFrom ? returnRow : undefined}
                    href={personHref(person.id)}
                    aria-current={you ? 'true' : undefined}
                    className={`-mx-4 flex min-h-14 items-center gap-3 border-b px-4 py-2.5 ${you ? 'border-indigo-100 bg-indigo-50' : 'border-slate-100 hover:bg-slate-50'}`}
                  >
                    <PersonCircle person={person} here="no" size="row" />
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="text-[15px] leading-5 font-bold break-words text-slate-900">
                        <ShownName person={person} />
                      </span>
                      {you && (
                        <span className="text-xs leading-4 font-semibold text-indigo-700">
                          You, on this phone
                        </span>
                      )}
                    </span>
                    <ChevronRight
                      size={20}
                      aria-hidden="true"
                      className="shrink-0 text-slate-600"
                    />
                  </RoomLink>
                </li>
              );
            })}
          </ul>
        )}
        <RoomLink
          href={addHref}
          className="-mx-4 flex min-h-14 items-center gap-2 px-4 text-[15px] font-bold text-indigo-700 hover:bg-indigo-50"
        >
          <Plus size={20} aria-hidden="true" />
          Add someone
        </RoomLink>
      </div>
    </div>
  );
}
