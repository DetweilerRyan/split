import { Trash2 } from 'lucide-react';
import { type SubmitEvent, useId, useRef, useState } from 'react';

import { type Participant, type ParticipantId } from '@/domain/receipt/roomSnapshot';
import type { Scheduler } from '@/utils/scheduler';

import { PersonCircle } from '../PersonCircle';
import { RoomLink } from '../RoomLink';
import { ShownName } from '../ShownName';
import { useRefusal } from '../useRefusal';
import { NameLine } from './NameLine';
import { BAR_ACTION, BackButton, PageBar, type PageConnection } from './PageBar';
import { peopleNameRefusal, renameAdvice } from './peopleNames';
import { RemoveQuestion } from './RemoveQuestion';

type PersonPageProps = {
  /** Everyone on the bill, in the order they were added (#397), as the room has them now. */
  readonly participants: readonly Participant[];
  /** Whose page this is, from its address, or `null` when it names nobody; it may name nobody on the bill. */
  readonly id: ParticipantId | null;
  /**
   * Whether this phone has heard from the room since it opened, so a person it doesn't list isn't on
   * the bill, rather than not heard of yet.
   */
  readonly roomAnswered: boolean;
  /** Who this phone is, whose page says "You, on this phone", or `null` for nobody yet. */
  readonly youId: ParticipantId | null;
  /** Leaves for the People page, discarding a name typed and not saved, without asking. */
  readonly onBack: () => void;
  /** Gives the person `id` the name `name`, which they keep their claims under, then leaves. */
  readonly onRename: (id: ParticipantId, name: string) => void;
  /** Removes the person `id` from the bill, with their claims, once asked, then leaves. */
  readonly onRemove: (id: ParticipantId) => void;
  /** The address of the People page, offered when the person isn't on the bill. */
  readonly peopleHref: string;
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
 * A person's own page (#404), under the People page, as Splitwise and Settle Up have it: Back,
 * their name and Save at the top, above the on-screen keyboard; their circle, as the joining screen
 * draws it, beside the name's field, so it adds no height above the keyboard; the field, which
 * brings the keyboard up only when tapped; the line kept under it; and "Remove from the bill" at the bottom,
 * after a gap, so it stays under the keyboard while a name is typed, and asks before it removes.
 * Save, or the keyboard's Done, saves; a name no different leaves without saving. The circle and
 * the bar keep the saved name until then, since they say whose page it is. The page follows
 * the room live: a rename on another phone shows in the field until a name is typed over it, and
 * after that it's said under the field. A person who isn't on the bill, from an old link or
 * removed on another phone while the page is open, is said so, with the way to People; until the
 * phone has heard from the room, it says it can't tell yet, rather than that they're not on it.
 */
export function PersonPage(props: PersonPageProps) {
  const { participants, id } = props;
  const person = id === null ? undefined : participants.find((each) => each.id === id);
  const { lastSeen, waited } = useSeen(person, props.roomAnswered);
  // Removed here: the caller leaves, so the page shows nothing in the meantime.
  const [removedHere, setRemovedHere] = useState(false);
  if (removedHere) return null;
  if (person === undefined) {
    return (
      <NotOnTheBill
        why={
          lastSeen !== undefined
            ? { kind: 'removed', person: lastSeen }
            : { kind: props.roomAnswered ? 'notOnIt' : 'notHeard' }
        }
        onBack={props.onBack}
        peopleHref={props.peopleHref}
        connection={props.connection}
        // Someone removed while their page was open takes the form, and the focus in it, away.
        focusOnShow={lastSeen !== undefined || !waited}
      />
    );
  }
  return (
    <PersonForm
      {...props}
      focusOnShow={!waited}
      person={person}
      onRemove={(removed) => {
        setRemovedHere(true);
        props.onRemove(removed);
      }}
    />
  );
}

/**
 * Who the page showed last, `lastSeen`, so it can say who was removed on another phone while it
 * was open; and whether it `waited` for the room, so what it shows once the room answers doesn't
 * take focus: the network moved, not the person.
 */
function useSeen(person: Participant | undefined, roomAnswered: boolean) {
  const [lastSeen, setLastSeen] = useState(person);
  if (person !== undefined && person !== lastSeen) setLastSeen(person);
  const [waited, setWaited] = useState(false);
  if (!waited && person === undefined && lastSeen === undefined && !roomAnswered) setWaited(true);
  return { lastSeen, waited };
}

/** A name typed over the person's, and the name they had when typing began. */
type Draft = { readonly text: string; readonly over: string };

/**
 * The name in the field: the person's saved name, following a rename from another phone, until a
 * name is typed over it. After that it keeps what's typed, and `renamedTo` is the name another
 * phone gave them since typing began, or `null` while nobody has.
 */
function useNameDraft(saved: string) {
  const [draft, setDraft] = useState<Draft | null>(null);
  if (draft === null)
    return {
      name: saved,
      renamedTo: null,
      type: (text: string) => setDraft({ text, over: saved }),
    };
  return {
    name: draft.text,
    renamedTo: draft.over === saved ? null : saved,
    type: (text: string) => setDraft({ text, over: draft.over }),
  };
}

function PersonForm({
  participants,
  person,
  youId,
  onBack,
  onRename,
  onRemove,
  scheduler,
  refusalGapMs,
  connection,
  focusOnShow,
}: PersonPageProps & { readonly person: Participant; readonly focusOnShow: boolean }) {
  const { name, renamedTo, type } = useNameDraft(person.name);
  const { refused, refuse } = useRefusal(scheduler, refusalGapMs);
  const formId = useId();
  const fieldId = useId();
  const lineId = useId();
  const you = person.id === youId;

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const why = peopleNameRefusal(name, 'save');
    refuse(why);
    if (why !== null) return;
    if (name.trim() === person.name) onBack();
    else onRename(person.id, name.trim());
  }

  return (
    <div className="flex min-h-dvh flex-col bg-white">
      <PageBar
        start={<BackButton onBack={onBack} />}
        connection={connection}
        focusOnShow={focusOnShow}
        title={
          <>
            <ShownName person={person} />
            {you && (
              <span className="block text-xs leading-4 font-semibold text-indigo-700">
                You, on this phone
              </span>
            )}
          </>
        }
        end={
          <button type="submit" form={formId} className={`${BAR_ACTION} font-extrabold`}>
            Save
          </button>
        }
      />
      <form
        id={formId}
        noValidate
        className="flex flex-1 flex-col px-4 pt-3 pb-6"
        onSubmit={submit}
      >
        <label htmlFor={fieldId} className="text-[13px] leading-[18px] font-bold text-slate-700">
          Name
        </label>
        <div className="mt-1.5 flex items-center gap-3">
          {/* The saved name's circle, which changes on Save, or when another phone renames them. */}
          <PersonCircle person={person} here="no" size="card" />
          <input
            id={fieldId}
            autoComplete="off"
            enterKeyHint="done"
            aria-invalid={refused !== null}
            aria-describedby={lineId}
            className="min-h-12 w-full min-w-0 flex-1 rounded-xl border-2 border-slate-300 bg-white px-3 text-base text-slate-900 outline-none focus:border-indigo-500 aria-[invalid=true]:border-rose-600"
            value={name}
            onChange={(event) => {
              type(event.target.value);
              refuse(null);
            }}
          />
        </div>
        <NameLine
          id={lineId}
          refused={refused}
          renamedTo={renamedTo}
          advice={renameAdvice(participants, person.id, name)}
          whom={you ? 'you' : 'them'}
        />
        {participants.length > 1 && (
          <>
            {/* Keeps Remove under the on-screen keyboard while a name is typed, where the browser fits the page above it. */}
            <div className="min-h-[200px] flex-1" />
            <RemoveFromTheBill person={person} onRemove={onRemove} />
          </>
        )}
      </form>
    </div>
  );
}

type RemoveFromTheBillProps = {
  readonly person: Participant;
  readonly onRemove: (id: ParticipantId) => void;
};

/**
 * "Remove from the bill", which asks first, as removing deletes their claims for good. Cancelling
 * the question gives focus back to the button.
 */
function RemoveFromTheBill({ person, onRemove }: RemoveFromTheBillProps) {
  const [asking, setAsking] = useState(false);
  const removeAgain = useRef(false);
  if (asking) {
    return (
      <RemoveQuestion
        person={person}
        onCancel={() => {
          removeAgain.current = true;
          setAsking(false);
        }}
        onRemove={() => onRemove(person.id)}
      />
    );
  }
  return (
    <button
      // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- A ref callback is given the DOM's own mutable element, which it focuses.
      ref={(button: HTMLButtonElement | null) => {
        if (button === null || !removeAgain.current) return;
        removeAgain.current = false;
        button.focus();
      }}
      type="button"
      className="flex min-h-12 items-center justify-center gap-2 rounded-xl border border-rose-200 bg-white text-[15px] font-bold text-rose-700 hover:bg-rose-50"
      onClick={() => setAsking(true)}
    >
      <Trash2 size={18} aria-hidden="true" />
      Remove from the bill
    </button>
  );
}

type NotOnTheBillProps = {
  /**
   * Why there's nobody to show: the person the page showed was removed on another phone, nobody on
   * the bill has the address's id, or the phone hasn't heard from the room yet to tell.
   */
  readonly why:
    | { readonly kind: 'removed'; readonly person: Participant }
    | { readonly kind: 'notOnIt' }
    | { readonly kind: 'notHeard' };
  readonly onBack: () => void;
  readonly peopleHref: string;
  readonly connection: PageConnection;
  readonly focusOnShow: boolean;
};

/** Says the person isn't on the bill, or can't be found yet, and leads to who is. */
function NotOnTheBill({ why, onBack, peopleHref, connection, focusOnShow }: NotOnTheBillProps) {
  return (
    <div className="flex min-h-dvh flex-col bg-white">
      <PageBar
        start={<BackButton onBack={onBack} />}
        title={why.kind === 'notHeard' ? 'Finding them' : 'Not on this bill'}
        connection={connection}
        focusOnShow={focusOnShow}
      />
      <div className="flex flex-col items-start gap-3 px-4 pt-4">
        <output className="block text-sm leading-5 break-words text-slate-800">
          {why.kind === 'removed' && (
            <>
              <strong className="font-bold text-slate-900">
                <ShownName person={why.person} />
              </strong>{' '}
              was removed from the bill on another phone.
            </>
          )}
          {why.kind === 'notOnIt' && 'This person isn’t on this bill.'}
          {why.kind === 'notHeard' &&
            'This phone hasn’t heard from the room yet, so it can’t show this person.'}
        </output>
        <RoomLink
          href={peopleHref}
          className="inline-flex min-h-12 items-center rounded-xl border border-slate-200 bg-white px-4 text-sm font-bold text-slate-700 hover:bg-slate-50"
        >
          See who’s on this bill
        </RoomLink>
      </div>
    </div>
  );
}
