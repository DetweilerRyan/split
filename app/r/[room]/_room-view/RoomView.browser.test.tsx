import { use } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { userEvent } from 'vitest/browser';
import * as Y from 'yjs';

import { amountSchema } from '@/domain/money/amount';
import { currencyCodeSchema, defaultCurrencyCode } from '@/domain/money/currency';
import { roomIdSchema } from '@/domain/room/roomId';
import { addPersonPath, peoplePath, personPath, roomPath } from '@/domain/room/roomPath';
import { fakeDevice } from '@/sync/deviceStorage.testing';
import { personIdNumbered, storeOver } from '@/sync/receiptStore.testing';
import { REMEMBERED_NAME_KEY, createRememberedName } from '@/sync/rememberedName';
import { createSavedIdentity } from '@/sync/savedIdentity';
import { fakeScheduler } from '@/utils/scheduler.testing';

import { RoomLink } from './RoomLink';
import { fakeHistory, fakePagePlace } from './roomPages.testing';
import { type RoomSlots, RoomView } from './RoomView';
import { ToastContext } from './Toast';
import { fakeViewerLocale } from './viewerLocale.testing';

// The ids the room gives Alex and Sam, added in turn, and Jamie, who joins after them.
const alexId = personIdNumbered(1);
const samId = personIdNumbered(2);
const jamieId = personIdNumbered(3);

// Each fake shows what RoomView gives it, and offers a button for each callback it's handed, so
// these tests check only how RoomView wires its slots and hooks together. Each slot's component
// and each hook has tests of its own, so what a hook does with a call is checked here only far
// enough to tell which handler the call reached. The fake person's page keeps a field's text as
// its state, as the real page does, so a test can see whether it survives leaving.
type PropsOf<Slot extends keyof RoomSlots> = RoomSlots[Slot] extends (props: infer Props) => unknown
  ? Readonly<Props>
  : never;

const roomId = roomIdSchema.parse('urn:split:room:5e1a0c2d-7b3f-4a19-8c6e-000000000003');

/** How long the room's toast stays up, as a test sets it. */
const TOAST_MS = 5000;

function FakeBar(props: PropsOf<'bar'>) {
  return (
    <header className={props.className}>
      <p>Bar sees {props.whoIsHere.status}</p>
      <p>You are {props.you.id}</p>
      <p>{props.editing ? 'Editing' : 'Not editing'}</p>
      <button onClick={props.onIdentity}>Who am I</button>
      <button onClick={props.onEdit}>Edit</button>
      <button onClick={props.onShare}>Share</button>
      <button onClick={props.onDetails}>Details</button>
    </header>
  );
}

function FakeBackground(props: PropsOf<'background'>) {
  return (
    <div className={props.className}>
      <p>Background sees {props.whoIsHere.status}</p>
      {props.children}
    </div>
  );
}

function FakeHeading(props: PropsOf<'heading'>) {
  return (
    <section aria-label="Heading">
      <h1>{props.title}</h1>
      {props.focusOnShow && <p>Heading takes focus</p>}
      <p>Meal: {props.mealType}</p>
      <p>Address: {props.address}</p>
      <p>Paid: {JSON.stringify(props.purchasedAt)}</p>
      <button onClick={props.onDetails}>Heading details</button>
    </section>
  );
}

function FakeWhoHadTheMeal(props: PropsOf<'whoHadTheMeal'>) {
  return (
    <section aria-label="Who had the meal">
      <p>Chips for {props.participants.map(({ name }) => name).join(', ')}</p>
      <RoomLink href={props.peopleHref}>People</RoomLink>
    </section>
  );
}

function FakeInvite(props: PropsOf<'invite'>) {
  return <button onClick={props.onShare}>Invite with {props.url}</button>;
}

function FakeItems(props: PropsOf<'items'>) {
  return (
    <section aria-label="Items">
      <p>
        Items for {props.you.id}, {props.mode.kind === 'editing' ? 'editing' : 'not editing'}
      </p>
      {props.mode.kind === 'editing' && props.mode.editor}
    </section>
  );
}

function FakeEditor(props: PropsOf<'editor'>) {
  return (
    <section aria-label="Edit receipt">
      <button onClick={() => props.notify('Rate unavailable')}>Notify</button>
    </section>
  );
}

function FakeSummary(props: PropsOf<'summary'>) {
  return (
    <section aria-label="Summary">
      <p>Summary of {props.snapshot.title}</p>
      <button onClick={props.onCopySummary}>Copy summary</button>
    </section>
  );
}

function FakePeople(props: PropsOf<'people'>) {
  return <p>Cards for {props.snapshot.participants.length} people</p>;
}

function FakeChooser(props: PropsOf<'chooser'>) {
  return (
    <dialog open aria-label="Chooser">
      <FakeToast />
      <p>
        Picking among {props.participants.length} people, as {props.youId}
      </p>
      {/* The real sheet closes itself after a pick, and after asking for People, so the fake does too. */}
      <button
        onClick={() => {
          props.onSelect(samId);
          closeAtOnce(props);
        }}
      >
        Pick Sam
      </button>
      <button
        onClick={() => {
          props.onPeople();
          closeAtOnce(props);
        }}
      >
        To People
      </button>
      <button onClick={() => closeAtOnce(props)}>Close chooser</button>
    </dialog>
  );
}

function FakePeoplePage(props: PropsOf<'peoplePage'>) {
  return (
    <main aria-label="People page">
      <p>People page, as {props.youId}</p>
      <p>People page while {props.whoIsHere.status}</p>
      <p>Returned from {props.returnedFrom ?? 'nobody'}</p>
      <button onClick={props.onBack}>People back</button>
      {props.participants.map((person) => (
        <RoomLink key={person.id} href={props.personHref(person.id)}>
          {`${person.name}'s page`}
        </RoomLink>
      ))}
      <RoomLink href={props.addHref}>Add someone</RoomLink>
    </main>
  );
}

function FakePersonPage(props: PropsOf<'personPage'>) {
  const person = props.participants.find(({ id }) => id === props.id);
  return (
    <main aria-label="Person page">
      <p>
        Page of {person?.name ?? 'nobody'}, {props.roomAnswered ? 'answered' : 'not answered'}, as{' '}
        {props.youId}
      </p>
      <p>Person page while {props.whoIsHere.status}</p>
      <input aria-label="Name" />
      <button onClick={props.onBack}>Person back</button>
      {props.id !== null && (
        <>
          <button onClick={() => props.onRename(props.id ?? samId, 'Samuel')}>Rename</button>
          <button onClick={() => props.onRemove(props.id ?? samId)}>Remove</button>
        </>
      )}
      <RoomLink href={props.peopleHref}>See who’s on this bill</RoomLink>
    </main>
  );
}

function FakeAddPage(props: PropsOf<'addPage'>) {
  return (
    <main aria-label="Add page">
      <p>Adding to {props.participants.length} people</p>
      <p>Add page while {props.whoIsHere.status}</p>
      <button onClick={props.onCancel}>Cancel adding</button>
      <button onClick={() => props.onAdd('Jamie')}>Add Jamie</button>
    </main>
  );
}

/** Closes a fake sheet as a person would, and has it gone at once, with no slide. */
function closeAtOnce(props: { readonly onClose: () => void; readonly onGone: () => void }) {
  props.onClose();
  props.onGone();
}

function FakeRestaurantModal(props: PropsOf<'restaurantModal'>) {
  return (
    <dialog open aria-label="Details">
      <FakeToast />
      <p>Details of {props.title}</p>
      <button onClick={() => closeAtOnce(props)}>Close details</button>
    </dialog>
  );
}

/**
 * Leaves as the real sheet does: closing it leaves it inert, on its way out and without its toast,
 * until the test says it has slid away.
 */
function FakeShareModal(props: PropsOf<'shareModal'>) {
  return (
    <>
      <dialog open aria-label="Share" inert={!props.open}>
        {props.open && <FakeToast />}
        <p>Link {props.url}</p>
        <button onClick={props.onCopy}>Copy link</button>
        <button onClick={props.onClose}>Close share</button>
      </dialog>
      {!props.open && <button onClick={props.onGone}>Share slid away</button>}
    </>
  );
}

/** The share sheet's own element, found whether or not it's inert, which hides it from a role. */
function shareSheet() {
  return document.querySelector('dialog[aria-label="Share"]');
}

/**
 * The joining screen: what the room tells it, and a way to take each way in, forgetting the name
 * this phone remembers or remembering the one joined with.
 */
function FakeJoining(props: PropsOf<'joining'>) {
  const { room } = props;
  return (
    <main aria-label="Joining">
      <p>Joining while {room.status}</p>
      <p>Remembers {props.rememberedName ?? 'no name'}</p>
      {room.status === 'online' && (
        <p>Here now: {room.hereNow.length === 0 ? 'nobody' : room.hereNow.join(', ')}</p>
      )}
      {room.status !== 'opening' &&
        room.people.map((person) => (
          <span key={person.id}>
            <button onClick={() => props.onJoinAs(person.id, 'forget')}>
              Join as {person.name}
            </button>
            <button onClick={() => props.onJoinAs(person.id, 'remember')}>
              Join as {person.name}, remembering
            </button>
          </span>
        ))}
      <button onClick={() => props.onJoinWithNewName('Jamie', 'forget')}>
        Join with a new name
      </button>
      <button onClick={() => props.onJoinWithNewName(' Jamie ', 'remember')}>
        Join with a new name, remembering
      </button>
    </main>
  );
}

function FakeToast() {
  const { message, pause, resume } = use(ToastContext);
  return (
    <>
      {message !== '' && <output>{message}</output>}
      <button onClick={pause}>Pause toast</button>
      <button onClick={resume}>Resume toast</button>
    </>
  );
}

const fakeSlots: RoomSlots = {
  bar: (props) => <FakeBar {...props} />,
  background: (props) => <FakeBackground {...props} />,
  heading: (props) => <FakeHeading {...props} />,
  invite: (props) => <FakeInvite {...props} />,
  items: (props) => <FakeItems {...props} />,
  editor: (props) => <FakeEditor {...props} />,
  summary: (props) => <FakeSummary {...props} />,
  people: (props) => <FakePeople {...props} />,
  whoHadTheMeal: (props) => <FakeWhoHadTheMeal {...props} />,
  chooser: (props) => <FakeChooser {...props} />,
  peoplePage: (props) => <FakePeoplePage {...props} />,
  personPage: (props) => <FakePersonPage {...props} />,
  addPage: (props) => <FakeAddPage {...props} />,
  restaurantModal: (props) => <FakeRestaurantModal {...props} />,
  shareModal: (props) => <FakeShareModal {...props} />,
  toast: <FakeToast />,
  joining: (props) => <FakeJoining {...props} />,
  full: <p>The room is full</p>,
};

/** The room's path, where a test opens it unless it says otherwise. */
const ROOM = roomPath(roomId);

/**
 * The room as its root renders it, at the path `history` shows, which follows the room's own
 * moves through the history.
 */
function AtPath({
  history,
  ...props
}: Omit<Parameters<typeof RoomView>[0], 'path'> & {
  readonly history: { readonly usePath: () => string };
}) {
  return <RoomView {...props} path={history.usePath()} />;
}

/**
 * The room over a receipt for `names`, on a phone that saved `saved` as who it is in the room, or
 * nothing when it's `null`, and that remembers `remembered` across rooms, or no name, opened at
 * `path`.
 */
async function renderRoom(
  names: readonly string[] = ['Alex', 'Sam'],
  saved: string | null = alexId,
  remembered: string | null = null,
  path: string = ROOM,
  // oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the fake history moves through its own entries, as the browser's does.
  history: ReturnType<typeof fakeHistory> = fakeHistory(path),
) {
  // The heading's details have no setter, as only an assistant writes them, so they go straight
  // into the room's document, as the assistant's room holds them.
  const doc = new Y.Doc();
  const meta = doc.getMap<unknown>('meta');
  meta.set('mealType', 'Late dinner');
  meta.set('address', '12 Harbour Street, Porto Vecchio');
  meta.set('purchasedAt', '2026-03-06T21:45');
  const store = storeOver(doc);
  store.setMeta('title', 'Trattoria Da Enzo');
  store.setMeta('currency', currencyCodeSchema.decode('EUR'));
  store.addItem('Pizza', '', amountSchema(defaultCurrencyCode).decode(10));
  names.forEach((name) => store.addParticipant(name));
  // The room has sent its receipt, so the joining screen has it to show.
  store.setCopy('current');
  const clipboard = { writeText: vi.fn<(text: string) => Promise<void>>(() => Promise.resolve()) };
  // The toast's scheduler stands still until a test advances it, so a toast stays up for as long
  // as a test checks it.
  const scheduler = fakeScheduler();
  const device = fakeDevice({
    ...(saved === null ? {} : { [`splitsmart-user-${roomId}`]: saved }),
    ...(remembered === null ? {} : { [REMEMBERED_NAME_KEY]: remembered }),
  });
  const place = fakePagePlace();
  const deps = {
    navigation: history.navigation,
    pagePlace: place.places,
    connection: { store, setIdentity: vi.fn() },
    clipboard,
    scheduler,
    savedIdentity: createSavedIdentity({ device }),
    rememberedName: createRememberedName({ device }),
  };
  // A German viewer, so a test sees the copied summary isn't in the test browser's own locale.
  const screen = await render(
    <AtPath
      history={history}
      roomId={roomId}
      origin="https://split.example"
      toastMs={TOAST_MS}
      slots={fakeSlots}
      deps={deps}
    />,
    { wrapper: fakeViewerLocale({ locale: 'de-DE' }).wrapper },
  );
  function button(name: string) {
    return userEvent.click(screen.getByRole('button', { name, exact: true }));
  }
  function dialog(name: string) {
    return screen.getByRole('dialog', { name });
  }
  /**
   * Advances the toast's scheduler, then waits a frame, so a clear it fires has rendered before
   * the next check: otherwise a check that the message is still shown passes before React renders.
   */
  async function advanceTimers(ms: number) {
    scheduler.advance(ms);
    await new Promise<void>((resolve) => {
      requestAnimationFrame(() => resolve());
    });
  }
  function link(name: string) {
    return userEvent.click(screen.getByRole('link', { name, exact: true }));
  }
  return {
    screen,
    store,
    device,
    button,
    link,
    dialog,
    clipboard,
    advanceTimers,
    history,
    place,
  };
}

describe('RoomView', () => {
  it('shows only that the room is full once a full room turns the phone away, with nothing else', async () => {
    const { screen, store, button, dialog } = await renderRoom();
    await button('Details');
    await expect.element(dialog('Details')).toBeVisible();
    store.setWhoIsHere({ status: 'full' });
    await expect.element(screen.getByText('The room is full')).toBeVisible();
    await expect.element(screen.getByRole('banner')).not.toBeInTheDocument();
    await expect
      .element(screen.getByText('Background sees', { exact: false }))
      .not.toBeInTheDocument();
    await expect.element(dialog('Details')).not.toBeInTheDocument();
  });

  it("gives each slot the room's receipt", async () => {
    const { screen } = await renderRoom();
    await expect.element(screen.getByRole('heading', { name: 'Trattoria Da Enzo' })).toBeVisible();
    const heading = screen.getByRole('region', { name: 'Heading' });
    await expect.element(heading.getByText('Meal: Late dinner')).toBeVisible();
    await expect
      .element(heading.getByText('Address: 12 Harbour Street, Porto Vecchio'))
      .toBeVisible();
    await expect.element(heading.getByText(/^Paid: .*"2026-03-06T21:45/u)).toBeVisible();
    await expect.element(screen.getByText('Summary of Trattoria Da Enzo')).toBeVisible();
    await expect.element(screen.getByText('Cards for 2 people')).toBeVisible();
  });

  it("shows only the joining screen while this phone hasn't said who it is", async () => {
    const { screen } = await renderRoom(['Alex', 'Sam'], null);
    const joining = screen.getByRole('main', { name: 'Joining' });
    await expect.element(joining.getByText('Joining while connecting')).toBeVisible();
    await expect.element(screen.getByRole('banner')).not.toBeInTheDocument();
    await expect
      .element(screen.getByText('Background sees', { exact: false }))
      .not.toBeInTheDocument();
  });

  it('gives the joining screen the people on the receipt, and who of them is here now', async () => {
    const { screen, store } = await renderRoom(['Alex', 'Sam'], null);
    store.setWhoIsHere({
      status: 'online',
      here: [{ id: '9', name: 'Sam', participantId: samId }],
    });
    await expect.element(screen.getByText(`Here now: ${samId}`)).toBeVisible();
    await expect.element(screen.getByRole('button', { name: 'Join as Alex' })).toBeVisible();
  });

  it('joins as the person chosen on the joining screen, then shows the room as them', async () => {
    const { screen, store } = await renderRoom(['Alex', 'Sam'], null);
    store.setWhoIsHere({ status: 'online', here: [] });
    await userEvent.click(screen.getByRole('button', { name: 'Join as Sam' }));
    await expect.element(screen.getByText(`You are ${samId}`)).toBeVisible();
    await expect.element(screen.getByRole('main', { name: 'Joining' })).not.toBeInTheDocument();
  });

  it('joins with a new name from the joining screen, adding them to the receipt', async () => {
    const { screen, store } = await renderRoom(['Alex', 'Sam'], null);
    store.setWhoIsHere({ status: 'online', here: [] });
    await userEvent.click(screen.getByRole('button', { name: 'Join with a new name' }));
    await expect.element(screen.getByText(`You are ${jamieId}`)).toBeVisible();
    await expect.element(screen.getByText('Cards for 3 people')).toBeVisible();
  });

  it('gives the joining screen no name when what this phone remembers names nobody', async () => {
    const { screen } = await renderRoom(['Alex', 'Sam'], null, '!!');
    await expect.element(screen.getByText('Remembers no name')).toBeVisible();
  });

  it('gives the joining screen the name this phone remembers, following another tab', async () => {
    const { screen, device } = await renderRoom(['Alex', 'Sam'], null, 'Big Mac Mia');
    await expect.element(screen.getByText('Remembers Big Mac Mia')).toBeVisible();
    device.anotherTabWrites(REMEMBERED_NAME_KEY, 'Mia M.');
    await expect.element(screen.getByText('Remembers Mia M.')).toBeVisible();
  });

  it('remembers the name of the person joined as, in place of the one before', async () => {
    const { screen, store, device } = await renderRoom(['Alex', 'Sam'], null, 'Big Mac Mia');
    store.setWhoIsHere({ status: 'online', here: [] });
    await userEvent.click(screen.getByRole('button', { name: 'Join as Sam, remembering' }));
    await expect.element(screen.getByText(`You are ${samId}`)).toBeVisible();
    expect(device.items.get(REMEMBERED_NAME_KEY)).toBe('Sam');
  });

  it('remembers a new name as the receipt has it', async () => {
    const { screen, store, device } = await renderRoom(['Alex', 'Sam'], null);
    store.setWhoIsHere({ status: 'online', here: [] });
    await userEvent.click(
      screen.getByRole('button', { name: 'Join with a new name, remembering' }),
    );
    await expect.element(screen.getByText(`You are ${jamieId}`)).toBeVisible();
    expect(device.items.get(REMEMBERED_NAME_KEY)).toBe('Jamie');
  });

  it.each(['Join as Sam', 'Join with a new name'])(
    'forgets the name remembered before on "%s" without remembering',
    async (way) => {
      const { screen, store, device } = await renderRoom(['Alex', 'Sam'], null, 'Big Mac Mia');
      store.setWhoIsHere({ status: 'online', here: [] });
      await userEvent.click(screen.getByRole('button', { name: way, exact: true }));
      await expect.element(screen.getByRole('main', { name: 'Joining' })).not.toBeInTheDocument();
      expect(device.items.has(REMEMBERED_NAME_KEY)).toBe(false);
    },
  );

  it('keeps the name remembered when the phone goes straight in, as who it was here', async () => {
    const { screen, device } = await renderRoom(['Alex', 'Sam'], samId, 'Big Mac Mia');
    await expect.element(screen.getByText(`You are ${samId}`)).toBeVisible();
    await expect.element(screen.getByRole('main', { name: 'Joining' })).not.toBeInTheDocument();
    expect(device.items.get(REMEMBERED_NAME_KEY)).toBe('Big Mac Mia');
  });

  it('shows the joining screen again once you remove who you are, and joining again brings back nothing that was open', async () => {
    const { screen, store, button, dialog } = await renderRoom(['Alex', 'Sam'], samId);
    store.setWhoIsHere({ status: 'online', here: [] });
    await button('Edit');
    await button('Who am I');
    store.removeParticipant(samId);
    await expect.element(screen.getByRole('main', { name: 'Joining' })).toBeVisible();
    await button('Join as Alex');
    await expect.element(screen.getByText(`You are ${alexId}`)).toBeVisible();
    await expect.element(dialog('Chooser')).not.toBeInTheDocument();
    await expect.element(screen.getByText('Not editing', { exact: true })).toBeVisible();
  });

  it('shows the joining screen once someone else removes who you are, closing the sheet you had open for good', async () => {
    const { screen, store, button, dialog } = await renderRoom(['Alex', 'Sam'], samId);
    store.setWhoIsHere({ status: 'online', here: [] });
    await button('Share');
    await expect.element(dialog('Share')).toBeVisible();
    store.removeParticipant(samId);
    await expect.element(screen.getByRole('main', { name: 'Joining' })).toBeVisible();
    await button('Join as Alex');
    await expect.element(screen.getByText(`You are ${alexId}`)).toBeVisible();
    await expect.element(dialog('Share')).not.toBeInTheDocument();
  });

  it('moves focus to the heading once you join, and not when you were already in the room', async () => {
    const before = await renderRoom();
    await expect.element(before.screen.getByText('Heading takes focus')).not.toBeInTheDocument();
    await before.screen.unmount();
    const { screen, store, button } = await renderRoom(['Alex', 'Sam'], null);
    store.setWhoIsHere({ status: 'online', here: [] });
    await button('Join as Sam');
    await expect.element(screen.getByText('Heading takes focus')).toBeVisible();
  });

  it('gives the joining screen the copy of the receipt the phone holds', async () => {
    const { screen, store } = await renderRoom(['Alex', 'Sam'], null);
    store.setCopy('saved');
    await expect.element(screen.getByText('Joining while connecting')).toBeVisible();
    store.setWhoIsHere({ status: 'reconnecting', here: [] });
    await expect.element(screen.getByText('Joining while reconnecting')).toBeVisible();
    store.setCopy('none');
    await expect.element(screen.getByText('Joining while opening')).toBeVisible();
  });

  it('gives the bar and the items who you are', async () => {
    const { screen } = await renderRoom();
    await expect.element(screen.getByText(`You are ${alexId}`)).toBeVisible();
    await expect.element(screen.getByText(`Items for ${alexId}, not editing`)).toBeVisible();
  });

  it('sticks the bar to the top of the page, above the content', async () => {
    const { screen } = await renderRoom();
    await expect
      .element(screen.getByRole('banner'))
      .toHaveStyle({ position: 'sticky', top: '0px', zIndex: '20' });
  });

  it('opens the chooser from the bar, and gives the bar and the items who you pick', async () => {
    const { screen, button, dialog } = await renderRoom();
    await button('Who am I');
    await expect
      .element(dialog('Chooser').getByText(`Picking among 2 people, as ${alexId}`))
      .toBeVisible();
    await button('Pick Sam');
    await expect.element(dialog('Chooser')).not.toBeInTheDocument();
    await expect.element(screen.getByText(`You are ${samId}`)).toBeVisible();
    await expect.element(screen.getByText(`Items for ${samId}, not editing`)).toBeVisible();
  });

  it('leads from the chooser to the People page, closing it', async () => {
    const { screen, button, dialog, history } = await renderRoom();
    await button('Who am I');
    await button('To People');
    await expect.element(screen.getByText(`People page, as ${alexId}`)).toBeVisible();
    expect(history.shown()).toBe(peoplePath(roomId));
    await expect.element(dialog('Chooser')).not.toBeInTheDocument();
  });

  it('gives who had the meal everyone on the bill, and leads from it to the People page', async () => {
    const { screen, link, history } = await renderRoom();
    await expect.element(screen.getByText('Chips for Alex, Sam')).toBeVisible();
    await link('People');
    expect(history.behind()).toStrictEqual([ROOM, peoplePath(roomId)]);
    await expect.element(screen.getByRole('main', { name: 'People page' })).toBeVisible();
  });

  it('shows the People page in place of the room, keeping the room mounted behind it', async () => {
    const { screen, link, button } = await renderRoom();
    await button('Edit');
    await link('People');
    await expect.element(screen.getByText('Bar sees opening')).not.toBeVisible();
    await expect.element(screen.getByRole('main', { name: 'People page' })).toBeVisible();
    await button('People back');
    await expect.element(screen.getByRole('banner')).toBeVisible();
    await expect.element(screen.getByText('Editing', { exact: true })).toBeVisible();
  });

  it('goes back through the history the way it came, from a person’s page to the room', async () => {
    const { screen, link, button, history } = await renderRoom();
    await link('People');
    await link("Sam's page");
    await expect.element(screen.getByText(`Page of Sam, answered, as ${alexId}`)).toBeVisible();
    expect(history.shown()).toBe(personPath(roomId, samId));
    await button('Person back');
    await expect.element(screen.getByRole('main', { name: 'People page' })).toBeVisible();
    await button('People back');
    await expect.element(screen.getByRole('banner')).toBeVisible();
    expect(history.behind()).toStrictEqual([ROOM]);
  });

  it('replaces a page opened from its own link with the one it’s under, on Back', async () => {
    const { screen, button, history } = await renderRoom(
      ['Alex', 'Sam'],
      alexId,
      null,
      personPath(roomId, samId),
    );
    await button('Person back');
    await expect.element(screen.getByRole('main', { name: 'People page' })).toBeVisible();
    expect(history.behind()).toStrictEqual([peoplePath(roomId)]);
    await button('People back');
    await expect.element(screen.getByRole('banner')).toBeVisible();
    expect(history.behind()).toStrictEqual([ROOM]);
  });

  it('follows the browser’s own Back to the page before', async () => {
    const { screen, link, history } = await renderRoom();
    await link('People');
    await link("Sam's page");
    history.goBack();
    await expect.element(screen.getByRole('main', { name: 'People page' })).toBeVisible();
    history.goBack();
    await expect.element(screen.getByRole('banner')).toBeVisible();
  });

  it('keeps where the room was when it leaves, returns there, and starts each other page at its top', async () => {
    const { link, button, place } = await renderRoom();
    await link('People');
    expect(place.toTop()).toBe(1);
    await link("Sam's page");
    expect(place.toTop()).toBe(2);
    await button('Person back');
    await button('People back');
    expect(place.restored()).toStrictEqual([{ scrollY: 100, focused: null }]);
  });

  it('renames someone on their page, then leaves for the People page', async () => {
    const { screen, store, link, button } = await renderRoom();
    await link('People');
    await link("Sam's page");
    await button('Rename');
    await expect.element(screen.getByRole('main', { name: 'People page' })).toBeVisible();
    expect(store.getSnapshot().participants.map(({ name }) => name)).toStrictEqual([
      'Alex',
      'Samuel',
    ]);
  });

  it('removes someone on their page, then leaves for the People page', async () => {
    const { screen, link, button } = await renderRoom();
    await link('People');
    await link("Sam's page");
    await button('Remove');
    await expect.element(screen.getByRole('main', { name: 'People page' })).toBeVisible();
    await expect.element(screen.getByText('Chips for Alex', { exact: true })).toBeInTheDocument();
  });

  it('shows the joining screen once you remove yourself on your page', async () => {
    const { screen, link, button } = await renderRoom();
    await link('People');
    await link("Alex's page");
    await button('Remove');
    await expect.element(screen.getByRole('main', { name: 'Joining' })).toBeVisible();
  });

  it('adds someone, without making them you, then leaves for the People page', async () => {
    const { screen, link, button } = await renderRoom();
    await link('People');
    await link('Add someone');
    await expect.element(screen.getByText('Adding to 2 people')).toBeVisible();
    await button('Add Jamie');
    await expect.element(screen.getByText(`People page, as ${alexId}`)).toBeVisible();
    await expect.element(screen.getByText("Jamie's page")).toBeVisible();
  });

  it('leaves the page that adds someone for the People page on Cancel', async () => {
    const { screen, link, button } = await renderRoom();
    await link('People');
    await link('Add someone');
    await button('Cancel adding');
    await expect.element(screen.getByRole('main', { name: 'People page' })).toBeVisible();
  });

  it('opens the page that adds someone from its own link', async () => {
    const { screen } = await renderRoom(['Alex', 'Sam'], alexId, null, addPersonPath(roomId));
    await expect.element(screen.getByText('Adding to 2 people')).toBeVisible();
  });

  it('tells a person’s page whether the room has answered, and gives it nobody for a link naming nobody', async () => {
    const { screen, store } = await renderRoom(
      ['Alex', 'Sam'],
      alexId,
      null,
      `${peoplePath(roomId)}/someone`,
    );
    await expect.element(screen.getByText(`Page of nobody, answered, as ${alexId}`)).toBeVisible();
    await expect.element(screen.getByRole('button', { name: 'Rename' })).not.toBeInTheDocument();
    store.setCopy('saved');
    await expect
      .element(screen.getByText(`Page of nobody, not answered, as ${alexId}`))
      .toBeVisible();
  });

  it('goes back to the room from People reached through “See who’s on this bill” on a removed person’s page', async () => {
    const { screen, store, link, button, history } = await renderRoom();
    await link('People');
    await link("Sam's page");
    store.removeParticipant(samId);
    await expect.element(screen.getByText(`Page of nobody, answered, as ${alexId}`)).toBeVisible();
    await link('See who’s on this bill');
    await expect.element(screen.getByRole('main', { name: 'People page' })).toBeVisible();
    await button('People back');
    await expect.element(screen.getByRole('banner')).toBeVisible();
    expect(history.behind()).toStrictEqual([ROOM]);
  });

  it('goes back through the history after a reload, which keeps each page’s way there', async () => {
    const before = await renderRoom();
    await before.link('People');
    await before.screen.unmount();
    const { screen, button, history } = await renderRoom(
      ['Alex', 'Sam'],
      alexId,
      null,
      before.history.shown(),
      before.history,
    );
    await button('People back');
    await expect.element(screen.getByRole('banner')).toBeVisible();
    expect(history.behind()).toStrictEqual([ROOM]);
  });

  it('replaces People with the room on Back while offline, as going back may need the network', async () => {
    const { screen, store, link, button, history } = await renderRoom();
    await link('People');
    store.setWhoIsHere({ status: 'offline', wereHere: [] });
    await expect.element(screen.getByText('People page while offline')).toBeVisible();
    await button('People back');
    await expect.element(screen.getByRole('banner')).toBeVisible();
    expect(history.behind()).toStrictEqual([ROOM, ROOM]);
  });

  it('replaces a page on Back when the way it keeps doesn’t end at it', async () => {
    const { screen, link, button, history } = await renderRoom();
    await link('People');
    history.navigation.replace(peoplePath(roomId), [ROOM, personPath(roomId, samId)]);
    await button('People back');
    await expect.element(screen.getByRole('banner')).toBeVisible();
    expect(history.behind()).toStrictEqual([ROOM, ROOM]);
  });

  it('starts another person’s page afresh, with nothing typed on the page before', async () => {
    const { screen, link, history } = await renderRoom();
    await link('People');
    await link("Sam's page");
    await userEvent.fill(screen.getByRole('textbox', { name: 'Name' }), 'Typed for Sam');
    history.navigation.push(personPath(roomId, alexId), []);
    await expect.element(screen.getByText(`Page of Alex, answered, as ${alexId}`)).toBeVisible();
    await expect.element(screen.getByRole('textbox', { name: 'Name' })).toHaveValue('');
  });

  it('tells the People page whose page it was reached back from', async () => {
    const { screen, link, button } = await renderRoom();
    await link('People');
    await expect.element(screen.getByText('Returned from nobody')).toBeVisible();
    await link("Sam's page");
    await button('Person back');
    await expect.element(screen.getByText(`Returned from ${samId}`)).toBeVisible();
  });

  it('gives each page the room’s connection', async () => {
    const { screen, store, link } = await renderRoom();
    store.setWhoIsHere({ status: 'offline', wereHere: [] });
    await link('People');
    await expect.element(screen.getByText('People page while offline')).toBeVisible();
    await link("Sam's page");
    await expect.element(screen.getByText('Person page while offline')).toBeVisible();
    store.setWhoIsHere({ status: 'reconnecting', here: [] });
    await expect.element(screen.getByText('Person page while reconnecting')).toBeVisible();
  });

  it('gives focus back in the room, or to its first control when what had it has gone', async () => {
    const { screen, button, place } = await renderRoom();
    await button('Who am I');
    await button('To People');
    await button('People back');
    await expect.element(screen.getByRole('banner')).toBeVisible();
    const fallback = place.restoredWith()[0]?.[1];
    if (!(fallback instanceof HTMLElement)) throw new Error('No room to fall back on.');
    expect(fallback.contains(screen.getByRole('banner').element())).toBe(true);
  });

  it('closes a sheet that was open when another page shows', async () => {
    const { button, dialog, history } = await renderRoom();
    await button('Share');
    await expect.element(dialog('Share')).toBeVisible();
    history.navigation.push(peoplePath(roomId), []);
    await expect.element(dialog('Share')).not.toBeInTheDocument();
    history.goBack();
    expect(shareSheet()).toBeNull();
  });

  it('shows the joining screen on a people page until this phone says who it is, then the page', async () => {
    const { screen, store } = await renderRoom(['Alex', 'Sam'], null, null, peoplePath(roomId));
    store.setWhoIsHere({ status: 'online', here: [] });
    await expect.element(screen.getByRole('main', { name: 'Joining' })).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: 'Join as Sam', exact: true }));
    await expect.element(screen.getByText(`People page, as ${samId}`)).toBeVisible();
  });

  it.each(['Details', 'Heading details'])(
    "opens the restaurant's details from the bar's menu or the heading (%s), and closes them",
    async (opener) => {
      const { button, dialog } = await renderRoom();
      await button(opener);
      await expect
        .element(dialog('Details').getByText('Details of Trattoria Da Enzo'))
        .toBeVisible();
      await button('Close details');
      await expect.element(dialog('Details')).not.toBeInTheDocument();
    },
  );

  it("opens the same share dialog from the invite card, which shows the room's link", async () => {
    const { button, dialog } = await renderRoom();
    const link = 'https://split.example/r/XhoMLXs_ShmMbgAAAAAAAwy';
    await button(`Invite with ${link}`);
    await expect.element(dialog('Share').getByText(`Link ${link}`)).toBeVisible();
  });

  it("gives the bar and the background who's here", async () => {
    const { screen } = await renderRoom();
    await expect.element(screen.getByText('Bar sees opening')).toBeVisible();
    await expect.element(screen.getByText('Background sees opening')).toBeVisible();
    await expect.element(screen.getByText('The room is full')).not.toBeInTheDocument();
  });

  it("opens the share dialog from the bar with the room's link, copies it, and closes", async () => {
    const { button, dialog, clipboard } = await renderRoom();
    const link = 'https://split.example/r/XhoMLXs_ShmMbgAAAAAAAwy';
    await button('Share');
    await expect.element(dialog('Share').getByText(`Link ${link}`)).toBeVisible();
    await button('Copy link');
    expect(clipboard.writeText).toHaveBeenCalledExactlyOnceWith(link);
    await button('Close share');
    await button('Share slid away');
    expect(shareSheet()).toBeNull();
  });

  it("copies the receipt's summary, in the viewer's locale, not its link, from the summary", async () => {
    const { button, clipboard } = await renderRoom();
    await button('Copy summary');
    expect(clipboard.writeText).toHaveBeenCalledOnce();
    const copied = clipboard.writeText.mock.calls[0]?.[0];
    expect(copied).toContain('Trattoria Da Enzo');
    expect(copied).toContain('10,00\u00a0€');
    expect(copied).not.toContain('€10.00');
    expect(copied).not.toContain('/r/XhoMLXs_ShmMbgAAAAAAAwy');
  });

  it('shows the editor, and gives the items editing, while editing from the bar', async () => {
    const { screen, button } = await renderRoom();
    const editor = screen.getByRole('region', { name: 'Edit receipt' });
    await expect.element(editor).not.toBeInTheDocument();
    await button('Edit');
    await expect.element(screen.getByText('Editing', { exact: true })).toBeVisible();
    await expect.element(editor).toBeVisible();
    await expect.element(screen.getByText(`Items for ${alexId}, editing`)).toBeVisible();
    await button('Edit');
    await expect.element(screen.getByText('Not editing', { exact: true })).toBeVisible();
    await expect.element(editor).not.toBeInTheDocument();
  });

  it('holds the toast up while its toast pauses it, and lets it clear once resumed', async () => {
    const { screen, button, advanceTimers } = await renderRoom();
    await button('Copy summary');
    await expect.element(screen.getByRole('status')).toHaveTextContent('Summary copied.');
    await button('Pause toast');
    await advanceTimers(TOAST_MS * 2);
    await expect.element(screen.getByRole('status')).toHaveTextContent('Summary copied.');
    await button('Resume toast');
    await advanceTimers(TOAST_MS);
    await expect.element(screen.getByRole('status')).not.toBeInTheDocument();
  });

  it("shows the editor's notices as the room's toast", async () => {
    const { screen, button } = await renderRoom();
    await button('Edit');
    await button('Notify');
    await expect.element(screen.getByRole('status')).toHaveTextContent('Rate unavailable');
  });

  it('leaves its toast to an open dialog, which shows it', async () => {
    const { screen, button, dialog } = await renderRoom();
    await button('Copy summary');
    await expect.element(screen.getByRole('status')).toBeVisible();
    await button('Share');
    await expect.element(dialog('Share').getByRole('status')).toBeVisible();
    expect(screen.getByRole('status').all()).toHaveLength(1);
    await button('Close share');
    await expect.element(screen.getByRole('status')).toBeVisible();
  });

  it('shows its own toast, where it can be heard, as soon as a sheet starts to leave', async () => {
    const { screen, button } = await renderRoom();
    await button('Share');
    await button('Close share');
    await button('Copy summary');
    const status = screen.getByRole('status');
    await expect.element(status).toBeVisible();
    expect(status.element().closest('[inert]')).toBeNull();
    expect(shareSheet()).not.toBeNull();
  });

  it('brings a sheet on its way out back up when its opener is tapped again', async () => {
    const { screen, button, dialog } = await renderRoom();
    await button('Share');
    await button('Close share');
    await button('Share');
    await expect.element(dialog('Share')).toBeVisible();
    expect(shareSheet()?.hasAttribute('inert')).toBe(false);
    await expect
      .element(screen.getByRole('button', { name: 'Share slid away' }))
      .not.toBeInTheDocument();
  });

  it('replaces a sheet on its way out with another at once, so only one is ever on screen', async () => {
    const { button, dialog } = await renderRoom();
    await button('Share');
    await button('Close share');
    await button('Details');
    await expect.element(dialog('Details')).toBeVisible();
    expect(shareSheet()).toBeNull();
  });
});
