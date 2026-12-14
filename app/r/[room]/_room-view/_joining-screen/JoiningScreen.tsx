import { type ReactNode, useEffect, useId, useRef, useState, type SubmitEvent } from 'react';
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
 *   the room hasn't answered yet. It shows as opening until `offlineAfterMs`, then as offline.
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
   * What times the wait before opening shows its progress, and the gap before a refusal is said
   * again, as `useRefusal` says. Pass the same one on every render.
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
   * shows that copy as offline.
   */
  readonly offlineAfterMs: number;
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
  const opening = <Opening scheduler={scheduler} progressAfterMs={config.progressAfterMs} />;
  if (room.status === 'opening') return opening;
  const choosing = (
    <Choosing
      receipt={room.receipt}
      people={room.people}
      presence={presenceIn(room)}
      onJoinAs={onJoinAs}
      onJoinWithNewName={onJoinWithNewName}
      scheduler={scheduler}
      refusalGapMs={config.refusalGapMs}
    />
  );
  if (room.status !== 'connecting') return choosing;
  return (
    <AfterWaiting scheduler={scheduler} ms={config.offlineAfterMs} before={opening}>
      {choosing}
    </AfterWaiting>
  );
}

/** Who `room` can tell is here. A phone still connecting shows only once it's offline. */
function presenceIn(room: Exclude<JoiningRoom, { readonly status: 'opening' }>): Presence {
  switch (room.status) {
    case 'online':
      return { status: 'online', here: room.hereNow };
    case 'reconnecting':
      return { status: 'reconnecting', here: room.hereAMomentAgo };
    case 'connecting':
    case 'offline':
      return { status: 'offline' };
  }
}

/** What the joining screen can tell of who is here: now, a moment ago, or nothing while offline. */
type Presence =
  | { readonly status: 'online' | 'reconnecting'; readonly here: readonly ParticipantId[] }
  | { readonly status: 'offline' };

type AfterWaitingProps = {
  readonly scheduler: Pick<Scheduler, 'after'>;
  readonly ms: number;
  /** What shows until `ms` has passed. */
  readonly before: ReactNode;
  /** What shows once it has. */
  readonly children: ReactNode;
};

/** Shows `before` until `ms` has passed since it first showed, then `children`. */
function AfterWaiting({ scheduler, ms, before, children }: AfterWaitingProps) {
  const [waited, setWaited] = useState(false);
  useEffect(() => scheduler.after(ms, () => setWaited(true)), [scheduler, ms]);
  return waited ? children : before;
}

type OpeningProps = {
  readonly scheduler: Pick<Scheduler, 'after'>;
  readonly progressAfterMs: number;
};

/**
 * While nothing about the receipt has arrived: after `progressAfterMs`, the screen's shape and what
 * it's doing fade in. The status's region is there from the start, so a screen reader hears it
 * once it's said.
 */
function Opening({ scheduler, progressAfterMs }: OpeningProps) {
  const [waited, setWaited] = useState(false);
  useEffect(
    () => scheduler.after(progressAfterMs, () => setWaited(true)),
    [scheduler, progressAfterMs],
  );
  return (
    <main
      className={`page-column flex min-h-screen flex-col gap-3.5 py-7 transition-opacity duration-150 ${waited ? 'opacity-100' : 'opacity-0'}`}
    >
      <div aria-hidden="true" className="flex flex-col gap-3.5">
        <div className="h-7.5 w-[55%] rounded-lg bg-slate-200" />
        <div className="h-7.5 w-[85%] rounded-lg bg-slate-200" />
        <div className="h-4 w-[45%] rounded-md bg-slate-200" />
      </div>
      {/* oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- <output> is for the result of a calculation; this is what the screen is doing. */}
      <p role="status" className="mt-6 text-[15px] font-semibold text-slate-600">
        {waited ? 'Opening the receipt…' : ''}
      </p>
    </main>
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
    <main className="page-column flex min-h-screen flex-col gap-4 py-6">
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
      <ConnectionNote presence={presence} />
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
    </main>
  );
}

/**
 * What the screen says of the connection when it can't show who's here now: offline, that it can't
 * tell, and reconnecting, that the names marked are as of when this phone lost touch. Its status
 * region is always there, drawing no box of its own, so a screen reader hears each change.
 */
function ConnectionNote({ presence }: { readonly presence: Presence }) {
  return (
    // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- <output> is for the result of a calculation; this is the connection's state.
    <div role="status" className="contents">
      {presence.status === 'offline' && (
        <p className="rounded-xl border border-dashed border-slate-400 bg-slate-100 px-3 py-2.5 text-[13px] leading-snug font-semibold text-slate-700">
          You're offline, so we can't see who's here now. You can still choose your name.
        </p>
      )}
      {presence.status === 'reconnecting' && (
        <p className="rounded-xl border border-dashed border-amber-400 bg-amber-50 px-3 py-2.5 text-[13px] leading-snug font-semibold text-amber-900">
          {presence.here.length === 0
            ? 'Reconnecting.'
            : 'Reconnecting. The names marked were here when this phone lost touch.'}
        </p>
      )}
    </div>
  );
}

/** Whether someone is using `person` on another phone: now, a moment ago, or not as far as known. */
function hereOf(presence: Presence, person: Participant): Here {
  if (presence.status === 'offline' || !presence.here.includes(person.id)) return 'no';
  return presence.status === 'online' ? 'now' : 'aMomentAgo';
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
