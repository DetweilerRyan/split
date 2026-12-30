import {
  type ComponentProps,
  type ReactNode,
  ViewTransition,
  useEffect,
  useId,
  useRef,
  useState,
  type SubmitEvent,
} from 'react';

import { purchaseDayText } from '@/domain/receipt/mealInfo';
import { type ParticipantId } from '@/domain/receipt/participantId';
import {
  type Participant,
  type RoomSnapshot,
  findParticipant,
  shownName,
} from '@/domain/receipt/roomSnapshot';
import { joiningAsAnother } from '@/domain/room/shownNames';
import type { Scheduler } from '@/utils/scheduler';

import type { AnimationFrames } from '../animationFrames';
import { type Here } from '../PersonCircle';
import { UnreadableNote } from '../UnreadableNote';
import { usePeopleInPlace } from '../usePeopleInPlace';
import { useRefusal } from '../useRefusal';
import { useSettledStatus } from '../useSettledStatus';
import { useViewerLocale } from '../viewerLocale';
import { type Asking, IsThatYouSheet } from './IsThatYouSheet';
import { joinAnswer } from './joinAnswer';
import { JoinAsRemembered, type RememberedOnReceipt } from './JoinAsRemembered';
import { NameField } from './NameField';
import { NameRow } from './NameRow';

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
 * Being asked whether to join with the name this phone remembers, typing a name on the receipt, being
 * asked whether it's you, and being told apart from someone with the same name are the screen's own
 * states, on top of any but `opening`.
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

/**
 * Whether joining leaves this phone remembering the name joined with, to offer on another receipt,
 * or forgetting the one it remembered before.
 */
export type Remembering = 'remember' | 'forget';

type JoiningScreenProps = {
  readonly room: JoiningRoom;
  /**
   * The name this phone remembers for the person joining, from joining another receipt, or `null`
   * when it remembers none. The screen offers it before asking who they are. It's read once, as the
   * screen opens: a change after that changes nothing. It must be a name someone can join with:
   * the remembered name's storage checks that once, as it reads, so the screen doesn't again.
   */
  readonly rememberedName: string | null;
  /**
   * Whether this phone has heard from the room since the screen opened: its first sync. Names that
   * arrive before that, or with it, show at once, as the screen loading; after it, others' changes
   * animate.
   */
  readonly roomAnswered: boolean;
  /** Joins as someone already on the receipt, remembering their name or forgetting it. */
  readonly onJoinAs: (id: ParticipantId, remembering: Remembering) => void;
  /** Joins with a name nobody on the receipt has, as typed, remembering it or forgetting it. */
  readonly onJoinWithNewName: (name: string, remembering: Remembering) => void;
  /**
   * What times the screen's waits: before opening shows its progress, before a saved copy's names
   * show while the room hasn't answered, before reconnecting is said, and the gap before a refusal
   * is said again, as `useRefusal` says. Pass the same one on every render.
   */
  readonly scheduler: {
    /** The time in milliseconds on a monotonic clock, which only measures how long passed. */
    readonly now: () => number;
    /**
     * Calls `done` after `ms` milliseconds, a whole number from 0 to `MAX_DELAY_MS`. Returns a
     * function that cancels it, if it hasn't run.
     */
    readonly after: (ms: number, done: () => void) => () => void;
  };
  /** What times the list's measurements, as `usePeopleInPlace` says. Pass the same one on every render. */
  readonly frames: AnimationFrames;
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

/**
 * How the person came to "Who are you?": as the screen opened, from "Use a different name", or from
 * saying they aren't the person on the receipt shown by the name this phone remembers, `name`.
 * Focus moves to the heading, as a screen opening, except after saying they aren't that person,
 * when the field holds `name` and takes focus, so they type the name they'll join with first.
 */
type Arrival =
  | { readonly kind: 'opened' }
  | { readonly kind: 'differentName' }
  | { readonly kind: 'notThem'; readonly name: string };

/**
 * Which question the screen asks: whether to join as the name this phone remembers, or who you
 * are, and how the person came to it.
 */
type Step =
  | { readonly kind: 'joinAsRemembered'; readonly name: string }
  | { readonly kind: 'whoAreYou'; readonly arrival: Arrival };

/** The screen's first question: the name this phone remembers, if it remembers one. */
function firstStep(rememberedName: string | null): Step {
  if (rememberedName === null) return { kind: 'whoAreYou', arrival: { kind: 'opened' } };
  return { kind: 'joinAsRemembered', name: rememberedName };
}

/**
 * The joining screen: "Who are you?", the receipt being joined, a field for your name, and the
 * names on the receipt to choose from. Nothing of the room shows until a name is chosen.
 *
 * When this phone remembers a name, the screen first asks whether to join with it, as
 * `JoinAsRemembered` says. "Use a different name" goes on to "Who are you?", with focus on its
 * heading.
 * Saying yes there keeps the name remembered; "Who are you?" remembers what joins only when its box
 * is ticked, and otherwise forgets the name remembered before.
 *
 * - **A name on the receipt** joins as that person when its row is tapped. The rows mark who is
 *   here now.
 * - **A name typed** that's on the receipt marks that row "Same name" in place, and nothing else
 *   moves. Join then asks in a sheet whether it's them, saying what they'd be shown as if not, such
 *   as "Bob 2". "No" joins at once as another person with the name.
 * - **A name that names nobody** is refused beside the field, keeping what was typed.
 */
export function JoiningScreen({
  room,
  rememberedName,
  roomAnswered,
  onJoinAs,
  onJoinWithNewName,
  scheduler,
  frames,
  config,
}: JoiningScreenProps) {
  const progressShows = useAfter(scheduler, config.progressAfterMs);
  const gaveUpWaiting = useAfter(scheduler, config.offlineAfterMs);
  // Once the names show, they stay, so a change in the connection never restarts the screen and
  // loses what was typed or asked.
  const [choosing, setChoosing] = useState(false);
  if (!choosing && namesShow(room, gaveUpWaiting)) setChoosing(true);
  const [step, setStep] = useState(() => firstStep(rememberedName));
  const arrived = room.status === 'opening' ? null : room;
  const presence = arrived === null ? null : presenceIn(arrived);
  const note = useConnectionNote(
    presence,
    step.kind === 'whoAreYou',
    scheduler,
    config.statusSettlesMs,
  );
  const status = statusOf(choosing, note, progressShows);
  return (
    <main className={`page-column flex min-h-screen flex-col gap-4 pt-6 ${choosing ? '' : 'pb-6'}`}>
      {choosing && arrived !== null && presence !== null ? (
        <Question
          step={step}
          onDifferentName={(notThem) =>
            setStep({ kind: 'whoAreYou', arrival: arrivalAfter(notThem) })
          }
          receipt={arrived.receipt}
          people={arrived.people}
          presence={presence}
          roomAnswered={roomAnswered}
          onJoinAs={onJoinAs}
          onJoinWithNewName={onJoinWithNewName}
          scheduler={scheduler}
          frames={frames}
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
          <NoteSpace />
        </>
      )}
    </main>
  );
}

/**
 * How the person comes to "Who are you?" from "Join as …?": from "Use a different name", with
 * `null`, or from saying they aren't `notThem`.
 */
function arrivalAfter(notThem: Participant | null): Arrival {
  return notThem === null
    ? { kind: 'differentName' }
    : { kind: 'notThem', name: shownName(notThem) };
}

type QuestionProps = Pick<
  JoiningScreenProps,
  'roomAnswered' | 'onJoinAs' | 'onJoinWithNewName' | 'scheduler' | 'frames'
> & {
  readonly step: Step;
  /** Goes on to "Who are you?" from "Join as …?", as `JoinAsRemembered` says. */
  readonly onDifferentName: (notThem: Participant | null) => void;
  readonly refusalGapMs: number;
  readonly receipt: ReceiptToJoin;
  readonly people: readonly Participant[];
  readonly presence: Presence;
};

/**
 * The question the screen asks at `step`, once the receipt is here: whether to join with the name
 * this phone remembers, which keeps it remembered on yes, or "Who are you?".
 */
function Question({
  step,
  onDifferentName,
  receipt,
  people,
  presence,
  roomAnswered,
  onJoinAs,
  onJoinWithNewName,
  scheduler,
  frames,
  refusalGapMs,
}: QuestionProps) {
  const receiptLine = <JoiningLine receipt={receipt} />;
  switch (step.kind) {
    case 'joinAsRemembered':
      return (
        <RememberedQuestion
          remembered={rememberedOnReceipt(step.name, people, presence)}
          receiptLine={receiptLine}
          onJoinAs={onJoinAs}
          onJoinWithNewName={onJoinWithNewName}
          onDifferentName={onDifferentName}
        />
      );
    case 'whoAreYou':
      return (
        <Choosing
          receiptLine={receiptLine}
          people={people}
          presence={presence}
          roomAnswered={roomAnswered}
          arrival={step.arrival}
          onJoinAs={onJoinAs}
          onJoinWithNewName={onJoinWithNewName}
          scheduler={scheduler}
          frames={frames}
          refusalGapMs={refusalGapMs}
        />
      );
  }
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
 * goes doesn't say it again. Where no names are listed, it says only that it's reconnecting. What
 * settles doesn't depend on whether they're listed, so going on to the list says the rest at once.
 */
function useConnectionNote(
  presence: Presence | null,
  namesListed: boolean,
  scheduler: Pick<Scheduler, 'after'>,
  settlesMs: number,
): ConnectionNote {
  const settled = useSettledStatus(reconnectingWords(presence), scheduler, settlesMs);
  return noteFor(presence, namesListed ? settled : unlisted(settled));
}

/** What reconnecting says, or nothing while not reconnecting. */
function reconnectingWords(presence: Presence | null): string {
  if (presence?.status !== 'reconnecting') return '';
  return presence.here.length === 0 ? 'Reconnecting.' : reconnectingMarkedWords;
}

/** What reconnecting says, `settled`, where no names are listed to be marked. */
function unlisted(settled: string): string {
  return settled === '' ? '' : 'Reconnecting.';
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
      // Named, so a list's view transition draws it above the rows, as app/index.css says.
      className={`pointer-events-none fixed inset-x-0 bottom-4 z-40 transition-opacity duration-(--duration-spring-fast-effects) ease-(--ease-spring-fast-effects) [view-transition-name:connection-note] ${note.kind === 'none' ? 'opacity-0' : 'opacity-100'}`}
    >
      <div className="page-column">
        {/* Only the note itself takes a tap, and only while it shows, so a tap on it never reaches
            a name behind it, and one beside it or as it fades out still does. */}
        <p
          className={`shadow-lg ${noteStyles[shown.kind]} ${note.kind === 'none' ? '' : 'pointer-events-auto'}`}
        >
          {shown.text}
        </p>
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
function NoteSpace() {
  return (
    <div ref={keepFocusClearOfTheNote} aria-hidden="true" className="invisible grid pb-4">
      {[offlineWords, unreachableWords, reconnectingMarkedWords].map((words) => (
        <p key={words} className={`col-start-1 row-start-1 ${noteStyles.out}`}>
          {words}
        </p>
      ))}
    </div>
  );
}

/**
 * Keeps whatever takes focus clear of the pinned note, at any width or text size, while `space`,
 * the note's room at the end of the page, shows: as focus arrives, and so before the browser
 * scrolls to it, sets the page's scroll padding to that room and the gap above it. It leaves the
 * page's scroll padding as it was once the joining screen goes, on joining.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the page's scroll padding is set through the element's document, which a readonly type can't reach.
function keepFocusClearOfTheNote(space: HTMLDivElement) {
  const owner = space.ownerDocument;
  const page = owner.documentElement;
  function fitPadding() {
    page.style.scrollPaddingBottom = `${space.offsetHeight + NOTE_GAP_PX}px`;
  }
  owner.addEventListener('focusin', fitPadding, true);
  return () => {
    owner.removeEventListener('focusin', fitPadding, true);
    page.style.removeProperty('scroll-padding-bottom');
  };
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

type ChoosingProps = Pick<
  JoiningScreenProps,
  'roomAnswered' | 'onJoinAs' | 'onJoinWithNewName' | 'scheduler' | 'frames'
> & {
  readonly refusalGapMs: number;
  /** The line saying which receipt is being joined, under the heading. */
  readonly receiptLine: ReactNode;
  readonly people: readonly Participant[];
  readonly presence: Presence;
  readonly arrival: Arrival;
};

/** Choosing who you are, once the receipt is here, online or from this phone's saved copy. */
function Choosing({
  receiptLine,
  people,
  presence,
  roomAnswered,
  arrival,
  onJoinAs,
  onJoinWithNewName,
  scheduler,
  frames,
  refusalGapMs,
}: ChoosingProps) {
  const [name, setName] = useState(() => (arrival.kind === 'notThem' ? arrival.name : ''));
  const [asking, setAsking] = useState<Asking | null>(null);
  const [remember, setRemember] = useState(false);
  const remembering = rememberingFor(remember);
  const { refused, refuse } = useRefusal(scheduler, refusalGapMs);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const fieldRef = useRef<HTMLInputElement>(null);

  // The screen has opened, so focus moves to its heading; or the person said they aren't someone
  // on the receipt, so it moves to the field, holding their name, to type the name they'll join
  // with. How they arrived never changes while it shows.
  const notThem = arrival.kind === 'notThem';
  useEffect(() => (notThem ? fieldRef : headingRef).current?.focus(), [notThem]);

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
        onJoinWithNewName(answer.name, remembering);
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
        {receiptLine}
      </header>
      <form noValidate onSubmit={submit}>
        <NameField
          ref={fieldRef}
          name={name}
          onChange={(typed) => {
            setName(typed);
            refuse(null);
          }}
          refused={refused}
          remember={remember}
          onRememberChange={setRemember}
        />
      </form>
      <NameList
        people={people}
        presence={presence}
        roomAnswered={roomAnswered}
        scheduler={scheduler}
        frames={frames}
        sameName={findParticipant(people, name)}
        onJoinAs={(id) => onJoinAs(id, remembering)}
      />
      {asking !== null && (
        <AskedSheet
          asking={asking}
          people={people}
          typed={name}
          onClose={() => setAsking({ ...asking, open: false })}
          onGone={() => setAsking(null)}
          onYes={(id) => onJoinAs(id, remembering)}
          onJoinAsAnother={(another) => onJoinWithNewName(another, remembering)}
          focusOnClose={fieldRef}
        />
      )}
    </>
  );
}

type AskedSheetProps = Pick<
  ComponentProps<typeof IsThatYouSheet>,
  'onClose' | 'onGone' | 'focusOnClose'
> & {
  readonly asking: Asking;
  readonly people: readonly Participant[];
  /** The name typed, which "No" joins with. */
  readonly typed: string;
  readonly onYes: (id: ParticipantId) => void;
  readonly onJoinAsAnother: (name: string) => void;
};

/**
 * "Is that you?" about the person asked about, as the receipt has them now: their shown name, and
 * what joining as someone else would show the person as, both worked out again as people join or
 * leave. Whether "No" joins with the name typed or with theirs follows how they were shown when
 * asked. If they're removed while it's up, it closes, and focus goes back to the field.
 */
function AskedSheet({ asking, people, typed, onYes, onJoinAsAnother, ...sheet }: AskedSheetProps) {
  const now = people.find((person) => person.id === asking.person.id);
  const person = now ?? asking.person;
  // The number they had when asked decides the name "No" joins with, so "Bob 2" typed joins as a
  // Bob even once the first Bob is removed and they're shown as "Bob".
  const another = joiningAsAnother(
    people,
    { name: person.name, number: asking.person.number },
    typed,
  );
  return (
    <IsThatYouSheet
      {...sheet}
      person={person}
      another={another}
      open={asking.open && now !== undefined}
      onYes={() => onYes(person.id)}
      onJoinAsAnother={() => onJoinAsAnother(another.name)}
    />
  );
}

/** What joining does with the name, given whether "Remember my name on this phone" is ticked. */
function rememberingFor(remember: boolean): Remembering {
  return remember ? 'remember' : 'forget';
}

/**
 * The name this phone remembers, as the receipt has it now: someone's on it, and whether they're
 * here, or nobody's.
 */
function rememberedOnReceipt(
  name: string,
  people: readonly Participant[],
  presence: Presence,
): RememberedOnReceipt {
  const person = findParticipant(people, name);
  if (person === undefined) return { kind: 'newName', name };
  return { kind: 'onReceipt', person, here: hereOf(presence, person) };
}

type RememberedQuestionProps = Pick<JoiningScreenProps, 'onJoinAs' | 'onJoinWithNewName'> & {
  readonly remembered: RememberedOnReceipt;
  readonly receiptLine: ReactNode;
  readonly onDifferentName: (notThem: Participant | null) => void;
};

/** Asks whether to join with the name this phone remembers. Yes keeps it remembered. */
function RememberedQuestion({
  remembered,
  receiptLine,
  onJoinAs,
  onJoinWithNewName,
  onDifferentName,
}: RememberedQuestionProps) {
  function yes() {
    if (remembered.kind === 'onReceipt') onJoinAs(remembered.person.id, 'remember');
    else onJoinWithNewName(remembered.name, 'remember');
  }
  return (
    <JoinAsRemembered
      remembered={remembered}
      receiptLine={receiptLine}
      onYes={yes}
      onDifferentName={onDifferentName}
    />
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

type NameListProps = Pick<JoiningScreenProps, 'roomAnswered' | 'scheduler' | 'frames'> & {
  readonly people: readonly Participant[];
  readonly presence: Presence;
  /** The person whose name is the one typed, if anyone's is. */
  readonly sameName: Participant | undefined;
  readonly onJoinAs: (id: ParticipantId) => void;
};

/**
 * The names on the receipt to choose from, or, with none yet, that you'll be the first. Others'
 * changes animate without moving what the person reads, as `usePeopleInPlace` says: each row is a
 * `<ViewTransition>`, directly inside the list's `map`, as React's list pattern asks.
 */
function NameList({
  people,
  presence,
  roomAnswered,
  scheduler,
  frames,
  sameName,
  onJoinAs,
}: NameListProps) {
  const headingId = useId();
  // Nobody is removed on this screen, so nobody closes up without a gap.
  const { rows, motion, gapMotion, listRef } = usePeopleInPlace(people, {
    loading: !roomAnswered,
    removedHere: [],
    scheduler,
    frames,
  });
  const empty = rows.length === 0;
  // The list stays on the page while it's empty, since React fades in a name only into a list
  // already there, as when the first name arrives.
  return (
    <section aria-labelledby={empty ? undefined : headingId} className="flex flex-col">
      {empty ? (
        <p className="text-[15px] text-slate-600">
          No one's on this receipt yet, so you'll be the first.
        </p>
      ) : (
        <h2 id={headingId} className="mb-2.5 text-sm font-bold text-slate-700">
          Or choose your name on the receipt
        </h2>
      )}
      <ul ref={listRef} aria-hidden={empty || undefined} className="flex flex-col gap-2">
        {rows.map(({ kind, person }) =>
          kind === 'person' ? (
            <ViewTransition key={person.id} {...motion}>
              <li>
                <NameRow
                  person={person}
                  here={hereOf(presence, person)}
                  sameName={person.id === sameName?.id}
                  onChoose={() => onJoinAs(person.id)}
                />
              </li>
            </ViewTransition>
          ) : (
            // The room a removed name leaves, holding an unseen copy of its row so it keeps its
            // height, until it closes.
            <ViewTransition key={`gap:${person.id}`} {...gapMotion}>
              <li data-gap={person.id} inert className="invisible">
                <NameRow person={person} here="no" sameName={false} onChoose={() => {}} />
              </li>
            </ViewTransition>
          ),
        )}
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
