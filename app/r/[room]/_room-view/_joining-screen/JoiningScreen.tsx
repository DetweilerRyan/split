import { type RefObject, useEffect, useId, useRef, useState, type SubmitEvent } from 'react';
import { purchaseDayText } from '@/domain/receipt/mealInfo';
import {
  type Participant,
  type ParticipantId,
  type RoomSnapshot,
  findParticipant,
} from '@/domain/receipt/roomSnapshot';
import type { Scheduler } from '@/utils/scheduler';
import { UnreadableNote } from '../UnreadableNote';
import { useRefusal } from '../useRefusal';
import { useSettledStatus } from '../useSettledStatus';
import { useViewerLocale } from '../viewerLocale';
import { IsThatYouSheet } from './IsThatYouSheet';
import { NameField } from './NameField';
import { type Here, NameRow } from './NameRow';
import { joinAnswer } from './joinAnswer';

/** What the joining screen says about the receipt being joined. */
export type ReceiptToJoin = Pick<RoomSnapshot, 'title' | 'mealType' | 'purchasedAt'>;

/**
 * The room as a newcomer sees it before they've said who they are:
 *
 * - **`opening`:** the link is open, but nothing about the receipt has arrived yet.
 * - **`connecting`:** the receipt and the names on it, from the copy this phone saved before, while
 *   the room hasn't answered yet. It shows as opening until `offlineAfterMs`, then with the names,
 *   saying the room can't be reached.
 * - **`online`:** the receipt and the names on it, and which of those someone is using on another
 *   phone right now. With no names, the newcomer will be the first.
 * - **`reconnecting`:** the same, while this phone has lost touch for a moment, with the names
 *   someone was using when it did, dimmed.
 * - **`offline`:** the same receipt and names, from this phone's copy. Who is here now is unknown.
 *
 * Typing a name on the receipt, being asked whether it's you, and being told apart from someone with
 * the same name are the screen's own states, on top of any but `opening`.
 */
export type JoiningRoom =
  | { readonly status: 'opening' }
  | {
      readonly status: 'connecting' | 'offline';
      readonly receipt: ReceiptToJoin;
      readonly people: readonly Participant[];
    }
  | {
      readonly status: 'online';
      readonly receipt: ReceiptToJoin;
      readonly people: readonly Participant[];
      /** The people on the receipt someone is using on another phone right now. */
      readonly hereNow: readonly ParticipantId[];
    }
  | {
      readonly status: 'reconnecting';
      readonly receipt: ReceiptToJoin;
      readonly people: readonly Participant[];
      /** The people on the receipt someone was using when this phone lost touch. */
      readonly hereAMomentAgo: readonly ParticipantId[];
    };

type JoiningScreenProps = {
  readonly room: JoiningRoom;
  /** Joins as someone already on the receipt. */
  readonly onJoinAs: (id: ParticipantId) => void;
  /** Joins with a name nobody on the receipt has, as typed. */
  readonly onJoinWithNewName: (name: string) => void;
  /**
   * What times the screen's waits: before opening shows its progress, before a saved copy's names
   * show while the room hasn't answered, before reconnecting is said, and the gap before a refusal
   * is said again, as `useRefusal` says. Pass the same one on every render.
   */
  readonly scheduler: Pick<Scheduler, 'after'>;
  readonly config: JoiningScreenConfig;
};

/** The waits the joining screen's design sets. */
export type JoiningScreenConfig = {
  /** How long, in milliseconds, the refusal beside the field stays empty before it's said. */
  readonly refusalGapMs: number;
  /**
   * How long, in milliseconds, opening waits before showing its progress, so a receipt that
   * arrives at once shows no flash of it.
   */
  readonly progressAfterMs: number;
  /**
   * How long, in milliseconds, a phone holding a saved copy waits for the room to answer before it
   * shows the names from that copy, saying it can't reach the receipt.
   */
  readonly offlineAfterMs: number;
  /**
   * How long, in milliseconds, reconnecting must last before the screen says so, as the room's bar
   * waits, so a brief drop says nothing and moves nothing.
   */
  readonly statusSettlesMs: number;
};

/** The sheet asking whether the person joining is `person`: up, or on its way out. */
type Asking = { readonly person: Participant; readonly open: boolean };

/**
 * The joining screen: "Who are you?", the receipt being joined, a field for your name, and the
 * names on the receipt to choose from. Nothing of the room shows until a name is chosen.
 *
 * - **A name on the receipt** joins as that person when its row is tapped. The rows mark who is
 *   here now.
 * - **A name typed** that's on the receipt marks that row "Same name" in place, and nothing else
 *   moves. Join then asks in a sheet whether it's them. "No" closes it and moves focus back to the
 *   field, which asks how to tell them apart.
 * - **A name that names nobody** is refused beside the field, keeping what was typed.
 */
export function JoiningScreen({
  room,
  onJoinAs,
  onJoinWithNewName,
  scheduler,
  config,
}: JoiningScreenProps) {
  const progressShows = useAfter(scheduler, config.progressAfterMs);
  const gaveUpWaiting = useAfter(scheduler, config.offlineAfterMs);
  // Once the names show, they stay, so a change in the connection never restarts the screen and
  // loses what was typed or asked.
  const [choosing, setChoosing] = useState(false);
  if (!choosing && namesShow(room, gaveUpWaiting)) setChoosing(true);
  const arrived = room.status === 'opening' ? null : room;
  const presence = arrived === null ? null : presenceIn(arrived);
  const note = useConnectionNote(presence, scheduler, config.statusSettlesMs);
  const status = statusOf(choosing, note, progressShows);
  const noteSpace = useRef<HTMLDivElement>(null);
  return (
    <main
      className={`page-column flex min-h-screen flex-col gap-4 pt-6 ${choosing ? '' : 'pb-6'}`}
      onFocusCapture={() => keepClearOfTheNote(noteSpace.current)}
    >
      {choosing && arrived !== null && presence !== null ? (
        <Choosing
          receipt={arrived.receipt}
          people={arrived.people}
          presence={presence}
          onJoinAs={onJoinAs}
          onJoinWithNewName={onJoinWithNewName}
          scheduler={scheduler}
          refusalGapMs={config.refusalGapMs}
        />
      ) : (
        <Placeholder shown={progressShows} />
      )}
      {/* One status region from the start, so a screen reader hears each change. Once the names
          show, what it says shows in the note pinned to the bottom of the screen. */}
      {/* oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- <output> is for the result of a calculation; this is what the screen is doing. */}
      <p role="status" className={status.style}>
        {status.text}
      </p>
      {choosing && (
        <>
          <PinnedNote note={note} />
          <NoteSpace ref={noteSpace} />
        </>
      )}
    </main>
  );
}

/**
 * Whether the names show: once the receipt has arrived and the connection has said who's here, or
 * the wait for it has passed.
 */
function namesShow(room: JoiningRoom, gaveUpWaiting: boolean): boolean {
  if (room.status === 'opening') return false;
  return room.status !== 'connecting' || gaveUpWaiting;
}

/** Whether `ms` has passed since the component first showed. */
function useAfter(scheduler: Pick<Scheduler, 'after'>, ms: number): boolean {
  const [passed, setPassed] = useState(false);
  useEffect(() => scheduler.after(ms, () => setPassed(true)), [scheduler, ms]);
  return passed;
}

/** Who `room` can tell is here. A phone still connecting, once the screen shows, can't reach it. */
function presenceIn(room: Exclude<JoiningRoom, { readonly status: 'opening' }>): Presence {
  switch (room.status) {
    case 'online':
      return { status: 'online', here: room.hereNow };
    case 'reconnecting':
      return { status: 'reconnecting', here: room.hereAMomentAgo };
    case 'connecting':
      return { status: 'unreachable' };
    case 'offline':
      return { status: 'offline' };
  }
}

/**
 * What the joining screen can tell of who is here: now, a moment ago, or nothing, offline or while
 * it can't reach the room.
 */
type Presence =
  | { readonly status: 'online' | 'reconnecting'; readonly here: readonly ParticipantId[] }
  | { readonly status: 'offline' | 'unreachable' };

/** What the screen says of the connection, and how it looks. */
type ConnectionNote = { readonly kind: 'none' | 'out' | 'reconnecting'; readonly text: string };

const offlineWords =
  "You're offline, so we can't see who's here now. You can still choose your name.";
const unreachableWords =
  "We can't reach the receipt right now, so we can't see who's here. You can still choose your name.";
const reconnectingMarkedWords =
  'Reconnecting. The names marked were here when this phone lost touch.';

/** Saying nothing of the connection. */
const noNote: ConnectionNote = { kind: 'none', text: '' };

/**
 * What the screen says of the connection when it can't show who's here now. Offline, and while it
 * can't reach the room, it says so at once. Reconnecting, it says the names marked are as of when
 * this phone lost touch, as the room's bar does: only once that has lasted `settlesMs`, so a brief
 * drop says nothing, and until being back online has lasted as long, so a connection that comes and
 * goes doesn't say it again.
 */
function useConnectionNote(
  presence: Presence | null,
  scheduler: Pick<Scheduler, 'after'>,
  settlesMs: number,
): ConnectionNote {
  const settled = useSettledStatus(reconnectingWords(presence), scheduler, settlesMs);
  return noteFor(presence, settled);
}

/** What reconnecting says, or nothing while not reconnecting. */
function reconnectingWords(presence: Presence | null): string {
  if (presence?.status !== 'reconnecting') return '';
  return presence.here.length === 0 ? 'Reconnecting.' : reconnectingMarkedWords;
}

/**
 * The note for `presence`, given what reconnecting says once a change to it has lasted: `settled`.
 * Out of touch, it says so at once; otherwise it says what has settled, as the bar does.
 */
function noteFor(presence: Presence | null, settled: string): ConnectionNote {
  switch (presence?.status) {
    case 'offline':
      return {
        kind: 'out',
        text: offlineWords,
      };
    case 'unreachable':
      return {
        kind: 'out',
        text: unreachableWords,
      };
    case 'reconnecting':
    case 'online':
    case undefined:
      return settled === '' ? noNote : { kind: 'reconnecting', text: settled };
  }
}

/**
 * The connection's note, pinned to the bottom of the screen over the page, as the room's toast is,
 * so it shows however long the list is. It fades in and out with the fast effects spring, which is
 * also what reduced motion plays, and keeps the last note while it fades out. It's drawn only: the
 * status region says it.
 */
function PinnedNote({ note }: { readonly note: ConnectionNote }) {
  const [last, setLast] = useState(note);
  if (note.kind !== 'none' && note.text !== last.text) setLast(note);
  const shown = note.kind === 'none' ? last : note;
  return (
    <div
      aria-hidden="true"
      data-testid="connection-note"
      className={`pointer-events-none fixed inset-x-0 bottom-4 z-40 transition-opacity duration-(--duration-spring-fast-effects) ease-(--ease-spring-fast-effects) ${note.kind === 'none' ? 'opacity-0' : 'opacity-100'}`}
    >
      <div className="page-column">
        <p className={`shadow-lg ${noteStyles[shown.kind]}`}>{shown.text}</p>
      </div>
    </div>
  );
}

/**
 * What the status region says, and how: the connection's note once the names show, which the
 * pinned note draws, or "Opening the receipt…" once that has taken a moment.
 */
function statusOf(choosing: boolean, note: ConnectionNote, progressShows: boolean) {
  if (choosing) return { style: 'sr-only', text: note.text };
  return { style: openingStyle, text: progressShows ? 'Opening the receipt…' : '' };
}

/**
 * Room at the end of the page for the pinned note, so it never covers the last name, and nothing
 * moves as it comes and goes. It's an invisible copy of each note the screen can pin, stacked, so
 * it's as tall as the tallest of them at any width or text size, with the note's own gap below.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- React's `RefObject` holds a mutable `current` the space's ref is written to, which a readonly type can't be.
function NoteSpace({ ref }: { readonly ref: RefObject<HTMLDivElement | null> }) {
  // Leaves the page's scroll padding as it was once the names go.
  useEffect(() => {
    const page = ref.current?.ownerDocument.documentElement;
    return () => {
      page?.style.removeProperty('scroll-padding-bottom');
    };
  }, [ref]);
  return (
    <div ref={ref} aria-hidden="true" className="invisible grid pb-4">
      {[offlineWords, unreachableWords, reconnectingMarkedWords].map((words) => (
        <p key={words} className={`col-start-1 row-start-1 ${noteStyles.out}`}>
          {words}
        </p>
      ))}
    </div>
  );
}

/**
 * Keeps whatever takes focus clear of the pinned note, at any width or text size: before the
 * browser scrolls to it, sets the page's scroll padding to the note's room at the end of the page,
 * and the gap above it. Focus events come before that scroll.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the page's scroll padding is set through the element's document, which a readonly type can't reach.
function keepClearOfTheNote(noteSpace: HTMLDivElement | null) {
  if (noteSpace === null) return;
  noteSpace.ownerDocument.documentElement.style.scrollPaddingBottom = `${noteSpace.offsetHeight + NOTE_GAP_PX}px`;
}

/** The gap between the page's content and the pinned note: the page's own gap, `gap-4`. */
const NOTE_GAP_PX = 16;

/** How the status looks while the receipt is on its way. */
const openingStyle = 'mt-6 text-[15px] font-semibold text-slate-600';

/** How each connection note looks: nothing, out of touch in slate, or reconnecting in amber. */
const noteStyles = {
  none: '',
  out: 'rounded-xl border border-dashed border-slate-400 bg-slate-100 px-3 py-2.5 text-[13px] leading-snug font-semibold text-slate-700',
  reconnecting:
    'rounded-xl border border-dashed border-amber-400 bg-amber-50 px-3 py-2.5 text-[13px] leading-snug font-semibold text-amber-900',
} as const;

/**
 * The screen's shape while nothing about the receipt has arrived, which fades in once `shown`, so
 * a receipt that arrives at once shows no flash of it.
 */
function Placeholder({ shown }: { readonly shown: boolean }) {
  return (
    <div
      aria-hidden="true"
      className={`flex flex-col gap-3.5 pt-1 transition-opacity duration-150 ${shown ? 'opacity-100' : 'opacity-0'}`}
    >
      <div className="h-7.5 w-[55%] rounded-lg bg-slate-200" />
      <div className="h-7.5 w-[85%] rounded-lg bg-slate-200" />
      <div className="h-4 w-[45%] rounded-md bg-slate-200" />
    </div>
  );
}

type ChoosingProps = Omit<JoiningScreenProps, 'room' | 'config'> & {
  readonly refusalGapMs: number;
  readonly receipt: ReceiptToJoin;
  readonly people: readonly Participant[];
  readonly presence: Presence;
};

/** Choosing who you are, once the receipt is here, online or from this phone's saved copy. */
function Choosing({
  receipt,
  people,
  presence,
  onJoinAs,
  onJoinWithNewName,
  scheduler,
  refusalGapMs,
}: ChoosingProps) {
  const [name, setName] = useState('');
  // Whom the person said they aren't, so the field asks how to tell them apart.
  const [apartFrom, setApartFrom] = useState<Participant | null>(null);
  const [asking, setAsking] = useState<Asking | null>(null);
  const { refused, refuse } = useRefusal(scheduler, refusalGapMs);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const fieldRef = useRef<HTMLInputElement>(null);

  // The screen has opened, so focus moves to its heading.
  useEffect(() => headingRef.current?.focus(), []);

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const answer = joinAnswer(name, people);
    refuse(answer.kind === 'refused' ? answer.why : null);
    switch (answer.kind) {
      case 'refused':
        return;
      case 'isThatYou':
        setAsking({ person: answer.person, open: true });
        return;
      case 'newName':
        onJoinWithNewName(answer.name);
    }
  }

  return (
    <>
      <header className="flex flex-col gap-2">
        <h1
          ref={headingRef}
          tabIndex={-1}
          className="text-3xl leading-[1.15] font-extrabold text-slate-900 outline-none"
        >
          Who are you?
        </h1>
        <JoiningLine receipt={receipt} />
      </header>
      <form noValidate onSubmit={submit}>
        <NameField
          ref={fieldRef}
          name={name}
          onChange={(typed) => {
            setName(typed);
            refuse(null);
          }}
          apartFrom={apartFrom}
          refused={refused}
        />
      </form>
      <NameList
        people={people}
        presence={presence}
        sameName={findParticipant(people, name)}
        onJoinAs={onJoinAs}
      />
      {asking !== null && (
        <IsThatYouSheet
          person={asking.person}
          open={asking.open}
          onClose={() => setAsking({ ...asking, open: false })}
          onGone={() => setAsking(null)}
          onYes={() => onJoinAs(asking.person.id)}
          onDifferentPerson={() => setApartFrom(asking.person)}
          focusOnClose={apartFrom === null ? undefined : fieldRef}
        />
      )}
    </>
  );
}

/** Whether someone is using `person` on another phone: now, a moment ago, or not as far as known. */
function hereOf(presence: Presence, person: Participant): Here {
  switch (presence.status) {
    case 'online':
      return presence.here.includes(person.id) ? 'now' : 'no';
    case 'reconnecting':
      return presence.here.includes(person.id) ? 'aMomentAgo' : 'no';
    case 'offline':
    case 'unreachable':
      return 'no';
  }
}

type NameListProps = {
  readonly people: readonly Participant[];
  readonly presence: Presence;
  /** The person whose name is the one typed, if anyone's is. */
  readonly sameName: Participant | undefined;
  readonly onJoinAs: (id: ParticipantId) => void;
};

/** The names on the receipt to choose from, or, with none yet, that you'll be the first. */
function NameList({ people, presence, sameName, onJoinAs }: NameListProps) {
  const headingId = useId();
  if (people.length === 0) {
    return (
      <p className="text-[15px] text-slate-600">
        No one's on this receipt yet, so you'll be the first.
      </p>
    );
  }
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-2.5">
      <h2 id={headingId} className="text-sm font-bold text-slate-700">
        Or choose your name on the receipt
      </h2>
      <ul className="flex flex-col gap-2">
        {people.map((person) => (
          <li key={person.id}>
            <NameRow
              person={person}
              here={hereOf(presence, person)}
              sameName={person.id === sameName?.id}
              onChoose={() => onJoinAs(person.id)}
            />
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * The receipt being joined, in a sentence under the heading: "You're joining Late dinner at
 * Trattoria Luigi, Friday, March 6 · 9:45 PM." The meal keeps the room heading's italic. A part the
 * receipt has nothing for is left out.
 */
function JoiningLine({ receipt }: { readonly receipt: ReceiptToJoin }) {
  const { locale, timeZone } = useViewerLocale();
  const when = purchaseDayText(receipt.purchasedAt, locale, timeZone);
  return (
    <p className="text-[15px] leading-normal text-slate-700">
      You're joining{' '}
      {receipt.mealType !== '' && (
        <>
          <span className="font-display font-semibold text-indigo-700 italic">
            {receipt.mealType} at
          </span>{' '}
        </>
      )}
      <strong className="font-bold text-slate-900">{receipt.title}</strong>
      {when !== null && (
        <>
          , {when}
          {receipt.purchasedAt.kind === 'invalid' && <UnreadableNote what="date" />}
        </>
      )}
      .
    </p>
  );
}
