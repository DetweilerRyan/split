import { use } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-react';
import { userEvent } from 'vitest/browser';
import * as Y from 'yjs';

import { amountSchema } from '@/domain/money/amount';
import { currencyCodeSchema, defaultCurrencyCode } from '@/domain/money/currency';
import { roomIdSchema } from '@/domain/room/roomId';
import { fakeDevice } from '@/sync/deviceStorage.testing';
import { personIdNumbered, storeOver } from '@/sync/receiptStore.testing';
import { REMEMBERED_NAME_KEY, createRememberedName } from '@/sync/rememberedName';
import { createSavedIdentity } from '@/sync/savedIdentity';
import { fakeScheduler } from '@/utils/scheduler.testing';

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
// enough to tell which handler the call reached. The identity fake keeps a field's text as its
// state, as the real dialog does, so a test can see whether it survives closing.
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

function FakeIdentityModal(props: PropsOf<'identityModal'>) {
  return (
    <dialog open aria-label="Identity">
      <FakeToast />
      <p>Picking among {props.participants.length} people</p>
      <input aria-label="Name" />
      {/* The real sheet closes itself after a pick or a join, so the fake does too. */}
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
          props.onAdd('Jamie');
          closeAtOnce(props);
        }}
      >
        Join as Jamie
      </button>
      <button onClick={() => props.onRemove(samId)}>Remove Sam</button>
      <button onClick={() => closeAtOnce(props)}>Close identity</button>
    </dialog>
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
  identityModal: (props) => <FakeIdentityModal {...props} />,
  restaurantModal: (props) => <FakeRestaurantModal {...props} />,
  shareModal: (props) => <FakeShareModal {...props} />,
  toast: <FakeToast />,
  joining: (props) => <FakeJoining {...props} />,
  full: <p>The room is full</p>,
};

/**
 * The room over a receipt for `names`, on a phone that saved `saved` as who it is in the room, or
 * nothing when it's `null`, and that remembers `remembered` across rooms, or no name.
 */
async function renderRoom(
  names: readonly string[] = ['Alex', 'Sam'],
  saved: string | null = alexId,
  remembered: string | null = null,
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
  const deps = {
    connection: { store, setIdentity: vi.fn() },
    clipboard,
    scheduler,
    savedIdentity: createSavedIdentity({ device }),
    rememberedName: createRememberedName({ device }),
  };
  // A German viewer, so a test sees the copied summary isn't in the test browser's own locale.
  const screen = await render(
    <RoomView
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
  return { screen, store, device, button, dialog, clipboard, advanceTimers };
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
    await button('Remove Sam');
    await expect.element(screen.getByRole('main', { name: 'Joining' })).toBeVisible();
    await button('Join as Alex');
    await expect.element(screen.getByText(`You are ${alexId}`)).toBeVisible();
    await expect.element(dialog('Identity')).not.toBeInTheDocument();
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

  it('opens the identity picker from the bar, and gives the bar and the items who you pick', async () => {
    const { screen, button, dialog } = await renderRoom();
    await button('Who am I');
    await expect.element(dialog('Identity').getByText('Picking among 2 people')).toBeVisible();
    await button('Pick Sam');
    await expect.element(dialog('Identity')).not.toBeInTheDocument();
    await expect.element(screen.getByText(`You are ${samId}`)).toBeVisible();
    await expect.element(screen.getByText(`Items for ${samId}, not editing`)).toBeVisible();
  });

  it("saves the identity picker's joins and removals to the room, and closes it", async () => {
    const { screen, button, dialog } = await renderRoom();
    await button('Who am I');
    await button('Join as Jamie');
    await expect.element(screen.getByText('Cards for 3 people')).toBeVisible();
    await button('Who am I');
    await button('Remove Sam');
    await expect.element(screen.getByText('Cards for 2 people')).toBeVisible();
    await button('Close identity');
    await expect.element(dialog('Identity')).not.toBeInTheDocument();
  });

  it('opens the identity picker afresh, without the name typed before it closed', async () => {
    const { button, dialog } = await renderRoom();
    await button('Who am I');
    await userEvent.fill(dialog('Identity').getByRole('textbox', { name: 'Name' }), 'Jamie');
    await button('Close identity');
    await button('Who am I');
    await expect.element(dialog('Identity').getByRole('textbox', { name: 'Name' })).toHaveValue('');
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
